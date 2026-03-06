/**
 * Utility – createTicketChannel
 * Creates a ticket channel and persists the Ticket document.
 * Called from modalsManager after the user submits their answers.
 */
const { ChannelType, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const Guild          = require('../data/models/Guild');
const Ticket         = require('../data/models/tickets');
const TicketCategory = require('../data/models/TicketCategory');

/**
 * @param {import('discord.js').Guild}  guild
 * @param {import('discord.js').User}   user
 * @param {import('../data/models/TicketCategory').default} category   Mongoose doc
 * @param {Array<{question:string, answer:string}>} answers
 * @param {string|null} panelId
 * @returns {Promise<import('discord.js').TextChannel>}
 */
async function createTicketChannel(guild, user, category, answers = [], panelId = null) {
    // ── 1. Increment guild ticket counter ─────────────────────────────────
    const guildDoc = await Guild.findOneAndUpdate(
        { guildId: guild.id },
        { $inc: { ticketCounter: 1 } },
        { upsert: true, new: true }
    );
    const ticketNumber = guildDoc.ticketCounter;

    // ── 2. Build channel name from format ─────────────────────────────────
    const channelName = (category.ticketNameFormat || 'ticket-{count}')
        .replace('{count}',    String(ticketNumber).padStart(4, '0'))
        .replace('{username}', user.username.toLowerCase().replace(/\s+/g, '-'))
        .replace('{category}', category.label.toLowerCase().replace(/\s+/g, '-'))
        .slice(0, 100);

    // ── 3. Build permission overwrites ────────────────────────────────────
    const overwrites = [
        { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
        {
            id: user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles]
        }
    ];
    for (const roleId of category.staffRoles) {
        overwrites.push({
            id: roleId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles,
                    PermissionFlagsBits.ManageMessages]
        });
    }

    // ── 4. Create the channel ─────────────────────────────────────────────
    const channel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: category.categoryChannel || null,
        permissionOverwrites: overwrites,
        topic: `Ticket #${ticketNumber} | Opened by ${user.tag} | Category: ${category.label}`
    });

    // ── 5. Save Ticket document ────────────────────────────────────────────
    const ticket = await Ticket.create({
        ticketNumber,
        guildId: guild.id,
        channelId: channel.id,
        userId: user.id,
        username: user.username,
        categoryId: category._id,
        panelId,
        answers
    });

    // ── 6. Build opening embed ─────────────────────────────────────────────
    const openMsg  = category.openMessage;
    const hexColor = openMsg.color ? openMsg.color.replace('#', '0x') : '0x5865F2';
    const embed    = new EmbedBuilder()
        .setTitle(openMsg.title || `${category.emoji} ${category.label}`)
        .setDescription(openMsg.description.replace('{user}', `<@${user.id}>`))
        .setColor(parseInt(hexColor, 16))
        .setTimestamp()
        .setFooter({ text: `Ticket #${String(ticketNumber).padStart(4, '0')} • ${guild.name}` });

    if (openMsg.thumbnail) embed.setThumbnail(openMsg.thumbnail);
    if (openMsg.image)     embed.setImage(openMsg.image);
    if (openMsg.footer)    embed.setFooter({ text: openMsg.footer });
    if (openMsg.fields?.length) embed.addFields(openMsg.fields);

    // Append user's answers as fields
    if (answers.length > 0) {
        embed.addFields(answers.map(a => ({ name: a.question, value: a.answer || '—', inline: false })));
    }

    // ── 7. Control row ────────────────────────────────────────────────────
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`ticket_close_${ticket._id}`)
            .setLabel('Close')
            .setEmoji('🔒')
            .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
            .setCustomId(`ticket_claim_${ticket._id}`)
            .setLabel('Claim')
            .setEmoji('✋')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`ticket_staff_panel_${ticket._id}`)
            .setLabel('Staff Controls')
            .setEmoji('⚙️')
            .setStyle(ButtonStyle.Secondary)
    );

    // ── 8. Send & pin opening message ─────────────────────────────────────
    const mentions = category.mentionRoles.map(r => `<@&${r}>`).join(' ');
    const sentMsg = await channel.send({
        content: `${mentions ? mentions + ' ' : ''}<@${user.id}> — Your ticket was opened.`,
        embeds: [embed],
        components: [row]
    });
    await sentMsg.pin().catch(() => {});

    return channel;
}

module.exports = { createTicketChannel };
