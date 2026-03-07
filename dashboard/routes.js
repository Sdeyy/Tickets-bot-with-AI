/**
 * Dashboard – Route definitions
 */
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const Guild          = require('../data/models/Guild');
const TicketPanel    = require('../data/models/TicketPanel');
const TicketCategory = require('../data/models/TicketCategory');
const Ticket         = require('../data/models/tickets');

// ─── Middleware helpers ───────────────────────────────────────────────────────
const isAuthenticated = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    req.session.returnTo = req.originalUrl;
    res.redirect('/login');
};

const hasGuildAccess = async (req, res, next) => {
    const { guildId } = req.params;
    const userGuild = req.user?.guilds?.find(g => g.id === guildId);
    if (!userGuild) return res.status(403).render('error', { layout: false, code: 403, message: 'You are not a member of this server.' });

    // Must have MANAGE_GUILD (0x20)
    const hasPerms = (BigInt(userGuild.permissions) & BigInt(0x20)) !== BigInt(0);
    if (!hasPerms) return res.status(403).render('error', { layout: false, code: 403, message: 'You need **Manage Server** permission to access the dashboard for this server.' });

    // Check bot is in the guild
    const botGuild = req.app.locals.client?.guilds.cache.get(guildId);
    if (!botGuild) {
        const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${req.app.locals.client?.user?.id}&permissions=8&scope=bot%20applications.commands&guild_id=${guildId}`;
        return res.render('invite', { layout: false, guildId, guildName: userGuild.name, inviteUrl, userGuild });
    }

    res.locals.guildId   = guildId;
    res.locals.botGuild  = botGuild;
    res.locals.userGuild = userGuild;
    next();
};

// ─────────────────────────────────────────────────────────────────────────────

module.exports = (app, client, passport) => {
    app.locals.client = client;

    // ═══════════════════════════════════════════════════════════════════════════
    // AUTH ROUTES
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/login', (req, res) => {
        if (req.isAuthenticated()) return res.redirect('/dashboard');
        res.render('login', { layout: false });
    });

    app.get('/auth/discord', passport.authenticate('discord'));

    app.get('/auth/discord/callback',
        passport.authenticate('discord', { failureRedirect: '/login' }),
        (req, res) => {
            const returnTo = req.session.returnTo || '/dashboard';
            delete req.session.returnTo;
            res.redirect(returnTo);
        }
    );

    app.get('/logout', (req, res, next) => {
        req.logout((err) => {
            if (err) return next(err);
            res.redirect('/');
        });
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // LANDING PAGE
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/', (req, res) => res.render('index', { layout: false }));

    // ── Transcript viewer (auth protected) ───────────────────────────────────
    const fs   = require('fs');
    const path = require('path');
    const TRANSCRIPTS_DIR = path.join(__dirname, '..', 'transcripts');

    app.get('/transcripts/:file', isAuthenticated, (req, res) => {
        // Sanitize filename — only allow safe characters
        const filename = req.params.file.replace(/[^a-zA-Z0-9_\-.]/g, '');
        const filepath = path.join(TRANSCRIPTS_DIR, filename);
        if (!fs.existsSync(filepath)) {
            return res.status(404).render('error', { layout: false, code: 404, message: 'Transcript not found.' });
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.sendFile(filepath);
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // SERVER SELECTION
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/dashboard', isAuthenticated, (req, res) => {
        const userGuilds = req.user.guilds || [];
        // Guilds where user has Manage Guild permission
        const manageableGuilds = userGuilds.filter(g => (BigInt(g.permissions) & BigInt(0x20)) !== BigInt(0));
        // Mark whether bot is present
        const guilds = manageableGuilds.map(g => ({
            ...g,
            botPresent: client.guilds.cache.has(g.id),
            iconURL: g.icon
                ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.${g.icon.startsWith('a_') ? 'gif' : 'png'}?size=128`
                : null
        }));
        res.locals.layout = false;
        res.render('servers', { guilds });
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // GUILD DASHBOARD – OVERVIEW
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/dashboard/:guildId', isAuthenticated, hasGuildAccess, async (req, res, next) => {
        try {
        const { guildId, botGuild } = res.locals;
        const [openCount, closedCount, panels, categories] = await Promise.all([
            Ticket.countDocuments({ guildId, status: 'open' }),
            Ticket.countDocuments({ guildId, status: 'closed' }),
            TicketPanel.countDocuments({ guildId }),
            TicketCategory.countDocuments({ guildId })
        ]);
        const recent = await Ticket.find({ guildId }).sort({ createdAt: -1 }).limit(5).lean();

        res.render('guild/index', { guildId, botGuild, openCount, closedCount, panels, categories, recent });
        } catch (err) { next(err); }
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // PANELS
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/dashboard/:guildId/panels', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId, botGuild } = res.locals;
        const panels = await TicketPanel.find({ guildId }).lean();
        res.render('guild/panels', { guildId, botGuild, panels });
    });

    app.post('/dashboard/:guildId/panels', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { name } = req.body;
        if (!name?.trim()) return res.redirect(`/dashboard/${guildId}/panels?error=name_required`);
        await TicketPanel.create({ guildId, name: name.trim() });
        res.redirect(`/dashboard/${guildId}/panels?success=panel_created`);
    });

    app.get('/dashboard/:guildId/panels/:panelId', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId, botGuild } = res.locals;
        const { panelId } = req.params;
        const [panel, allCategories] = await Promise.all([
            TicketPanel.findOne({ _id: panelId, guildId }).populate('categories').lean(),
            TicketCategory.find({ guildId }).lean()
        ]);
        if (!panel) return res.redirect(`/dashboard/${guildId}/panels?error=not_found`);
        res.render('guild/panel-edit', { guildId, botGuild, panel, allCategories });
    });

    app.post('/dashboard/:guildId/panels/:panelId', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { panelId } = req.params;
        const { name, title, description, color, thumbnail, image, footer, footerIcon, timestamp, categories } = req.body;

        const catIds = categories ? (Array.isArray(categories) ? categories : [categories]) : [];

        await TicketPanel.findOneAndUpdate({ _id: panelId, guildId }, {
            name,
            'embed.title': title,
            'embed.description': description,
            'embed.color': color || '#5865F2',
            'embed.thumbnail': thumbnail || null,
            'embed.image': image || null,
            'embed.footer': footer || null,
            'embed.footerIcon': footerIcon || null,
            'embed.timestamp': timestamp === 'on',
            categories: catIds
        });

        // If panel is deployed, update the message
        const panel = await TicketPanel.findById(panelId).populate('categories');
        if (panel?.channelId && panel?.messageId) {
            try {
                const ch = await client.channels.fetch(panel.channelId).catch(() => null);
                if (ch) {
                    const msg = await ch.messages.fetch(panel.messageId).catch(() => null);
                    if (msg) {
                        const styleMap = { Primary: ButtonStyle.Primary, Secondary: ButtonStyle.Secondary, Success: ButtonStyle.Success, Danger: ButtonStyle.Danger };
                        const hexColor = parseInt((panel.embed.color || '#5865F2').replace('#', ''), 16);
                        const embed = new EmbedBuilder()
                            .setTitle(panel.embed.title)
                            .setDescription(panel.embed.description)
                            .setColor(hexColor);
                        if (panel.embed.thumbnail) embed.setThumbnail(panel.embed.thumbnail);
                        if (panel.embed.image)     embed.setImage(panel.embed.image);
                        if (panel.embed.footer)    embed.setFooter({ text: panel.embed.footer });
                        if (panel.embed.timestamp) embed.setTimestamp();

                        const enabledCats = panel.categories.filter(c => c.enabled);
                        const rows = [];
                        for (let i = 0; i < Math.min(enabledCats.length, 25); i += 5) {
                            const row = new ActionRowBuilder();
                            enabledCats.slice(i, i + 5).forEach(cat => {
                                const btn = new ButtonBuilder()
                                    .setCustomId(`panel_open_${cat._id}`)
                                    .setLabel(cat.label)
                                    .setStyle(styleMap[cat.buttonStyle] || ButtonStyle.Primary);
                                if (cat.emoji) btn.setEmoji(cat.emoji);
                                row.addComponents(btn);
                            });
                            rows.push(row);
                        }
                        await msg.edit({ embeds: [embed], components: rows });
                    }
                }
            } catch (_) {}
        }

        res.redirect(`/dashboard/${guildId}/panels/${panelId}?success=saved`);
    });

    app.post('/dashboard/:guildId/panels/:panelId/delete', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { panelId } = req.params;
        await TicketPanel.findOneAndDelete({ _id: panelId, guildId });
        res.redirect(`/dashboard/${guildId}/panels?success=deleted`);
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // CATEGORIES
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/dashboard/:guildId/categories', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId, botGuild } = res.locals;
        const categories = await TicketCategory.find({ guildId }).lean();
        res.render('guild/categories', { guildId, botGuild, categories });
    });

    app.post('/dashboard/:guildId/categories', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { label } = req.body;
        if (!label?.trim()) return res.redirect(`/dashboard/${guildId}/categories?error=label_required`);
        const cat = await TicketCategory.create({ guildId, label: label.trim() });
        res.redirect(`/dashboard/${guildId}/categories/${cat._id}?success=created`);
    });

    app.get('/dashboard/:guildId/categories/:categoryId', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId, botGuild } = res.locals;
        const { categoryId } = req.params;

        const [category, guildChannels, guildRoles] = await Promise.all([
            TicketCategory.findOne({ _id: categoryId, guildId }).lean(),
            fetchGuildChannels(client, guildId),
            fetchGuildRoles(client, guildId)
        ]);

        if (!category) return res.redirect(`/dashboard/${guildId}/categories?error=not_found`);
        res.render('guild/category-edit', { guildId, botGuild, category, guildChannels, guildRoles });
    });

    app.post('/dashboard/:guildId/categories/:categoryId', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { categoryId } = req.params;
        const body = req.body;

        // Parse multi-value fields
        const staffRoles   = normalizeArray(body.staffRoles);
        const mentionRoles = normalizeArray(body.mentionRoles);
        const viewerRoles  = normalizeArray(body.viewerRoles);

        // Parse questions (q_label_0, q_placeholder_0, q_style_0, q_required_0)
        const questions = [];
        for (let i = 0; i < 5; i++) {
            const label = body[`q_label_${i}`];
            if (label?.trim()) {
                questions.push({
                    label: label.trim().slice(0, 45),
                    placeholder: (body[`q_placeholder_${i}`] || '').slice(0, 100),
                    style: body[`q_style_${i}`] === 'short' ? 'short' : 'paragraph',
                    required: body[`q_required_${i}`] === 'on',
                    minLength: parseInt(body[`q_minLength_${i}`]) || 1,
                    maxLength: parseInt(body[`q_maxLength_${i}`]) || 1000
                });
            }
        }

        await TicketCategory.findOneAndUpdate({ _id: categoryId, guildId }, {
            label:            body.label,
            emoji:            body.emoji || '🎫',
            description:      body.description || '',
            buttonStyle:      body.buttonStyle || 'Primary',
            categoryChannel:  body.categoryChannel || null,
            logChannel:       body.logChannel || null,
            transcriptChannel: body.transcriptChannel || null,
            ticketNameFormat: body.ticketNameFormat || 'ticket-{count}',
            maxTicketsPerUser: parseInt(body.maxTicketsPerUser) || 1,
            autoCloseHours:   parseInt(body.autoCloseHours) || 0,
            staffRoles,
            mentionRoles,
            viewerRoles,
            questions,
            enabled:          body.enabled === 'on',
            'openMessage.title':       body['openMessage.title'] || 'Support Ticket',
            'openMessage.description': body['openMessage.description'] || '',
            'openMessage.color':       body['openMessage.color'] || '#5865F2',
            'openMessage.thumbnail':   body['openMessage.thumbnail'] || null,
            'openMessage.image':       body['openMessage.image'] || null,
            'openMessage.footer':      body['openMessage.footer'] || null,
        });

        res.redirect(`/dashboard/${guildId}/categories/${categoryId}?success=saved`);
    });

    app.post('/dashboard/:guildId/categories/:categoryId/delete', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { categoryId } = req.params;
        await TicketCategory.findOneAndDelete({ _id: categoryId, guildId });
        res.redirect(`/dashboard/${guildId}/categories?success=deleted`);
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // TICKETS / LOGS
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/dashboard/:guildId/tickets', isAuthenticated, hasGuildAccess, async (req, res, next) => {
        try {
        const { guildId, botGuild } = res.locals;
        const page   = Math.max(1, parseInt(req.query.page) || 1);
        const limit  = 20;
        const status = req.query.status || 'all';
        const filter = { guildId };
        if (status !== 'all') filter.status = status;

        const [tickets, total] = await Promise.all([
            Ticket.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('categoryId').lean(),
            Ticket.countDocuments(filter)
        ]);

        const pages = Math.ceil(total / limit);
        res.render('guild/tickets', { guildId, botGuild, tickets, total, page, pages, status });
        } catch (err) { next(err); }
    });

    app.get('/dashboard/:guildId/tickets/:ticketId', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId, botGuild } = res.locals;
        const { ticketId } = req.params;
        const ticket = await Ticket.findOne({ _id: ticketId, guildId }).populate('categoryId').lean();
        if (!ticket) return res.redirect(`/dashboard/${guildId}/tickets?error=not_found`);
        res.render('guild/ticket-view', { guildId, botGuild, ticket });
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // SETTINGS
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/dashboard/:guildId/settings', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId, botGuild } = res.locals;
        const [guildDoc, guildChannels, guildRoles] = await Promise.all([
            Guild.findOne({ guildId }).lean(),
            fetchGuildChannels(client, guildId),
            fetchGuildRoles(client, guildId)
        ]);
        res.render('guild/settings', { guildId, botGuild, guildDoc, guildChannels, guildRoles });
    });

    app.post('/dashboard/:guildId/settings', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { transcriptChannel, dmOnClose, globalMaxTickets, ticketNameFormat } = req.body;

        await Guild.findOneAndUpdate({ guildId }, {
            'settings.transcriptChannel': transcriptChannel || null,
            'settings.dmOnClose':         dmOnClose === 'on',
            'settings.globalMaxTickets':  parseInt(globalMaxTickets) || 5,
            'settings.ticketNameFormat':  ticketNameFormat || 'ticket-{count}'
        }, { upsert: true });

        res.redirect(`/dashboard/${guildId}/settings?success=saved`);
    });

    // Command config (AJAX)
    const VALID_CMD_KEYS = ['close','reopen','claim','unclaim','rename','transcript','add','remove','delete'];
    app.post('/dashboard/:guildId/settings/command/:key', isAuthenticated, hasGuildAccess, async (req, res) => {
        const { guildId } = res.locals;
        const { key } = req.params;
        if (!VALID_CMD_KEYS.includes(key)) return res.status(400).json({ error: 'Invalid key' });
        const { enabled, staffOnly, allowedChannels, disabledChannels, allowedRoles, disabledRoles } = req.body;
        await Guild.findOneAndUpdate({ guildId }, {
            [`commandConfigs.${key}`]: {
                enabled:          enabled !== false && enabled !== 'false',
                staffOnly:        staffOnly === true || staffOnly === 'true',
                allowedChannels:  normalizeArray(allowedChannels),
                disabledChannels: normalizeArray(disabledChannels),
                allowedRoles:     normalizeArray(allowedRoles),
                disabledRoles:    normalizeArray(disabledRoles),
            }
        }, { upsert: true });
        res.json({ ok: true });
    });

    // ═══════════════════════════════════════════════════════════════════════════
    // API – CHANNELS & ROLES (for dropdowns in category editor)
    // ═══════════════════════════════════════════════════════════════════════════
    app.get('/api/guild/:guildId/channels', isAuthenticated, async (req, res) => {
        const channels = await fetchGuildChannels(client, req.params.guildId);
        res.json(channels);
    });

    app.get('/api/guild/:guildId/roles', isAuthenticated, async (req, res) => {
        const roles = await fetchGuildRoles(client, req.params.guildId);
        res.json(roles);
    });
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normalizeArray(val) {
    if (!val) return [];
    return Array.isArray(val) ? val.filter(Boolean) : [val].filter(Boolean);
}

async function fetchGuildChannels(client, guildId) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return [];
    const channels = guild.channels.cache;
    return channels
        .filter(c => [0, 2, 4].includes(c.type)) // text, voice, category
        .map(c => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId }))
        .sort((a, b) => {
            if (a.type === 4 && b.type !== 4) return -1;
            if (b.type === 4 && a.type !== 4) return 1;
            return a.name.localeCompare(b.name);
        });
}

async function fetchGuildRoles(client, guildId) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return [];
    return guild.roles.cache
        .filter(r => !r.managed && r.id !== guild.id)
        .map(r => ({ id: r.id, name: r.name, color: r.hexColor, position: r.position }))
        .sort((a, b) => b.position - a.position);
}
