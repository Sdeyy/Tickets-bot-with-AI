const {
    ApplicationCommandOptionType, EmbedBuilder, ActionRowBuilder, ButtonBuilder,
    ButtonStyle, PermissionFlagsBits, ChannelType
} = require('discord.js');
const TicketPanel    = require('../../data/models/TicketPanel');
const TicketCategory = require('../../data/models/TicketCategory');
const Ticket         = require('../../data/models/tickets');
const { generateTranscriptAndClose } = require('../../events/ticketButtons');

module.exports = {
    name: 'ticket',
    description: 'Ticket system management',
    options: [
        // ─── Staff / Admin commands ────────────────────────────────────
        {
            name: 'setup-panel',
            description: '📌 Deploy a ticket panel to a channel',
            type: ApplicationCommandOptionType.Subcommand,
            options: [
                {
                    name: 'channel',
                    description: 'Channel where the panel will be sent',
                    type: ApplicationCommandOptionType.Channel,
                    channelTypes: [ChannelType.GuildText],
                    required: true
                },
                {
                    name: 'panel-name',
                    description: 'Name of the panel to deploy (must exist on the dashboard)',
                    type: ApplicationCommandOptionType.String,
                    required: true,
                    autocomplete: true
                }
            ]
        },
        // ─── Ticket management commands ────────────────────────────────
        {
            name: 'close',
            description: '🔒 Close the current ticket',
            type: ApplicationCommandOptionType.Subcommand,
            options: [
                {
                    name: 'reason',
                    description: 'Reason for closing the ticket',
                    type: ApplicationCommandOptionType.String,
                    required: false
                }
            ]
        },
        {
            name: 'claim',
            description: '✋ Claim this ticket as your own',
            type: ApplicationCommandOptionType.Subcommand
        },
        {
            name: 'unclaim',
            description: '🤚 Release your claim on this ticket',
            type: ApplicationCommandOptionType.Subcommand
        },
        {
            name: 'add',
            description: '➕ Add a user to this ticket',
            type: ApplicationCommandOptionType.Subcommand,
            options: [
                {
                    name: 'user',
                    description: 'User to add',
                    type: ApplicationCommandOptionType.User,
                    required: true
                }
            ]
        },
        {
            name: 'remove',
            description: '➖ Remove a manually-added user from this ticket',
            type: ApplicationCommandOptionType.Subcommand,
            options: [
                {
                    name: 'user',
                    description: 'User to remove',
                    type: ApplicationCommandOptionType.User,
                    required: true
                }
            ]
        },
        {
            name: 'rename',
            description: '✏️ Rename this ticket channel',
            type: ApplicationCommandOptionType.Subcommand,
            options: [
                {
                    name: 'name',
                    description: 'New channel name',
                    type: ApplicationCommandOptionType.String,
                    required: true
                }
            ]
        },
        {
            name: 'transcript',
            description: '📄 Generate an HTML transcript of this ticket',
            type: ApplicationCommandOptionType.Subcommand
        },
        {
            name: 'delete',
            description: '🗑️ Permanently delete this ticket channel',
            type: ApplicationCommandOptionType.Subcommand
        }
    ],

    autocomplete: async (client, interaction) => {
        const focused = interaction.options.getFocused().toLowerCase();
        const panels  = await TicketPanel.find({ guildId: interaction.guildId }).lean();
        const choices = panels
            .filter(p => p.name.toLowerCase().includes(focused))
            .slice(0, 25)
            .map(p => ({ name: p.name, value: p.name }));
        await interaction.respond(choices);
    },

    run: async (client, interaction) => {
        const sub    = interaction.options.getSubcommand();
        const { guild, member } = interaction;
        const isAdmin = member.permissions.has(PermissionFlagsBits.ManageGuild);

        // ── 1. SETUP PANEL ──────────────────────────────────────────────
        if (sub === 'setup-panel') {
            if (!isAdmin) return interaction.reply({ content: '❌ You need **Manage Server** permission to deploy panels.', flags: 64 });

            await interaction.deferReply({ flags: 64 });

            const targetChannel = interaction.options.getChannel('channel');
            const panelName     = interaction.options.getString('panel-name');

            const panel = await TicketPanel.findOne({
                guildId: guild.id,
                name: { $regex: new RegExp(`^${panelName}$`, 'i') }
            }).populate('categories');

            if (!panel) {
                return interaction.editReply({ content: `❌ No panel named **${panelName}** found.\nCreate one first from the **dashboard** at \`http://localhost:${client.config.DASHBOARD_CONFIG.PORT}\`.` });
            }

            const enabledCats = panel.categories.filter(c => c.enabled);
            if (!enabledCats.length) {
                return interaction.editReply({ content: '❌ This panel has no enabled categories. Add categories from the dashboard first.' });
            }

            // Build embed
            const cfg   = panel.embed;
            const color = parseInt((cfg.color || '#5865F2').replace('#', ''), 16);
            const embed = new EmbedBuilder()
                .setTitle(cfg.title)
                .setDescription(cfg.description)
                .setColor(color);
            if (cfg.thumbnail)  embed.setThumbnail(cfg.thumbnail);
            if (cfg.image)      embed.setImage(cfg.image);
            if (cfg.footer)     embed.setFooter({ text: cfg.footer });
            if (cfg.timestamp)  embed.setTimestamp();

            // Build button rows (max 5 buttons per row, max 5 rows = 25)
            const styleMap = { Primary: ButtonStyle.Primary, Secondary: ButtonStyle.Secondary, Success: ButtonStyle.Success, Danger: ButtonStyle.Danger };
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

            const sent = await targetChannel.send({ embeds: [embed], components: rows });

            // Save deployment info
            panel.channelId = targetChannel.id;
            panel.messageId = sent.id;
            await panel.save();

            return interaction.editReply({ content: `✅ Panel **${panel.name}** deployed to ${targetChannel}.` });
        }

        // ── For all ticket commands below, check we're in a ticket channel ──
        const ticket = sub !== 'setup-panel'
            ? await Ticket.findOne({ channelId: interaction.channelId, guildId: guild.id, status: { $ne: 'deleted' } })
            : null;

        if (!ticket && sub !== 'setup-panel') {
            return interaction.reply({ content: '❌ This command can only be used inside a ticket channel.', flags: 64 });
        }

        const category = ticket ? await TicketCategory.findById(ticket.categoryId) : null;
        const isStaff  = category?.staffRoles?.some(r => member.roles.cache.has(r)) || isAdmin;

        // ── 2. CLOSE ────────────────────────────────────────────────────
        if (sub === 'close') {
            if (!isStaff && interaction.user.id !== ticket.userId) {
                return interaction.reply({ content: '❌ Only staff or the ticket owner can close this ticket.', flags: 64 });
            }
            const reason = interaction.options.getString('reason') || 'Closed by staff.';
            await interaction.deferReply({ flags: 64 });
            return generateTranscriptAndClose(interaction, ticket._id, reason);
        }

        // ── 3. CLAIM ────────────────────────────────────────────────────
        if (sub === 'claim') {
            if (!isStaff) return interaction.reply({ content: '❌ Only staff can claim tickets.', flags: 64 });
            if (ticket.claimedBy) return interaction.reply({ content: `❌ Already claimed by <@${ticket.claimedBy}>.`, flags: 64 });
            ticket.claimedBy = interaction.user.id;
            await ticket.save();
            return interaction.reply({ content: `✅ You have claimed this ticket.` });
        }

        // ── 4. UNCLAIM ──────────────────────────────────────────────────
        if (sub === 'unclaim') {
            if (!isStaff) return interaction.reply({ content: '❌ Only staff can unclaim tickets.', flags: 64 });
            ticket.claimedBy = null;
            await ticket.save();
            return interaction.reply({ content: '✅ Ticket unclaimed.' });
        }

        // ── 5. ADD ──────────────────────────────────────────────────────
        if (sub === 'add') {
            if (!isStaff) return interaction.reply({ content: '❌ Only staff can add users.', flags: 64 });
            const target = interaction.options.getUser('user');
            await interaction.channel.permissionOverwrites.edit(target.id, {
                ViewChannel: true, SendMessages: true, ReadMessageHistory: true
            });
            await Ticket.findByIdAndUpdate(ticket._id, { $addToSet: { addedUsers: target.id } });
            return interaction.reply({ content: `✅ Added ${target} to this ticket.` });
        }

        // ── 6. REMOVE ───────────────────────────────────────────────────
        if (sub === 'remove') {
            if (!isStaff) return interaction.reply({ content: '❌ Only staff can remove users.', flags: 64 });
            const target = interaction.options.getUser('user');
            if (target.id === ticket.userId) return interaction.reply({ content: '❌ You cannot remove the ticket owner.', flags: 64 });
            await interaction.channel.permissionOverwrites.delete(target.id).catch(() => {});
            await Ticket.findByIdAndUpdate(ticket._id, { $pull: { addedUsers: target.id } });
            return interaction.reply({ content: `✅ Removed ${target} from this ticket.` });
        }

        // ── 7. RENAME ───────────────────────────────────────────────────
        if (sub === 'rename') {
            if (!isStaff) return interaction.reply({ content: '❌ Only staff can rename tickets.', flags: 64 });
            const newName = interaction.options.getString('name')
                .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '').slice(0, 100);
            await interaction.channel.setName(newName);
            return interaction.reply({ content: `✅ Channel renamed to **${newName}**.` });
        }

        // ── 8. TRANSCRIPT ───────────────────────────────────────────────
        if (sub === 'transcript') {
            if (!isStaff) return interaction.reply({ content: '❌ Only staff can generate transcripts.', flags: 64 });
            await interaction.deferReply({ flags: 64 });
            try {
                const createHtmlTranscript = require('discord-html-transcripts');
                const attachment = await createHtmlTranscript.createTranscript(interaction.channel, {
                    filename: `transcript-${ticket.ticketNumber}.html`,
                    poweredBy: false
                });
                return interaction.editReply({ content: '📄 Transcript:', files: [attachment] });
            } catch (err) {
                return interaction.editReply({ content: '❌ Failed to generate transcript.' });
            }
        }

        // ── 9. DELETE ───────────────────────────────────────────────────
        if (sub === 'delete') {
            if (!isAdmin) return interaction.reply({ content: '❌ Only admins can permanently delete tickets.', flags: 64 });
            ticket.status = 'deleted';
            await ticket.save();
            await interaction.reply({ content: '🗑️ Deleting ticket in 5 seconds...' });
            setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
        }
    }
};
