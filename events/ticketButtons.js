/**
 * Handles all button and string select menu interactions for the ticket system.
 *
 * Button custom IDs:
 *   panel_open_<categoryId>              – user clicks a panel button
 *   ticket_close_<ticketId>              – close button inside ticket
 *   ticket_close_confirm_<ticketId>      – confirm close (ephemeral)
 *   ticket_close_cancel                  – cancel close
 *   ticket_claim_<ticketId>              – claim ticket
 *   ticket_unclaim_<ticketId>            – unclaim ticket
 *   ticket_reopen_<ticketId>             – reopen closed ticket
 *   ticket_delete_<ticketId>             – permanently delete ticket
 *   ticket_transcript_<ticketId>         – generate transcript
 *   ticket_staff_panel_<ticketId>        – open staff controls select menu
 *
 * Select menu custom IDs:
 *   ticket_staff_select_<ticketId>
 */

const fs             = require('fs');
const path           = require('path');
const client         = require('../index');
const {
    ModalBuilder, ActionRowBuilder, TextInputBuilder, TextInputStyle,
    ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder,
    PermissionFlagsBits
} = require('discord.js');
const createHtmlTranscript = require('discord-html-transcripts');
const TicketCategory = require('../data/models/TicketCategory');
const Ticket         = require('../data/models/tickets');

// Ensure transcripts directory exists
const TRANSCRIPTS_DIR = path.join(__dirname, '..', 'transcripts');
if (!fs.existsSync(TRANSCRIPTS_DIR)) fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });

// ─────────────────────────────────────────────────────────────────────────────
// Helper: build ticket-creation modal from category questions
// ─────────────────────────────────────────────────────────────────────────────
function buildTicketModal(category) {
    const modal = new ModalBuilder()
        .setCustomId(`ticket_create_${category._id}`)
        .setTitle(`${category.emoji} ${category.label}`);

    const questions = category.questions.length > 0 ? category.questions : [{
        label: 'Describe your issue',
        placeholder: 'Please provide as much detail as possible.',
        style: 'paragraph',
        required: true,
        minLength: 10,
        maxLength: 1000
    }];

    questions.slice(0, 5).forEach((q, i) => {
        modal.addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId(`q_${i}`)
                    .setLabel(q.label.slice(0, 45))
                    .setStyle(q.style === 'short' ? TextInputStyle.Short : TextInputStyle.Paragraph)
                    .setPlaceholder(q.placeholder || '')
                    .setRequired(q.required ?? true)
                    .setMinLength(q.minLength || 1)
                    .setMaxLength(q.maxLength || 1000)
            )
        );
    });
    return modal;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper: generate transcript, close ticket, send log
// Exported so modalsManager can use it too.
// ─────────────────────────────────────────────────────────────────────────────
async function generateTranscriptAndClose(interaction, ticketId, reason = 'No reason provided.') {
    const ticket = await Ticket.findById(ticketId);
    if (!ticket || ticket.status !== 'open') {
        const msg = { content: '❌ This ticket is already closed.', flags: 64 };
        if (interaction.deferred) return interaction.editReply(msg);
        return interaction.reply(msg);
    }

    const { guild } = interaction;
    const channel = guild.channels.cache.get(ticket.channelId);
    if (!channel) return;

    // Generate transcript attachment and save to disk
    let transcriptAttachment;
    const transcriptFilename = `transcript-${ticket.guildId}-${ticket.ticketNumber}.html`;
    try {
        transcriptAttachment = await createHtmlTranscript.createTranscript(channel, {
            filename: transcriptFilename,
            poweredBy: false
        });
        // Save HTML file to disk for web access
        const htmlBuffer = transcriptAttachment.attachment;
        if (htmlBuffer) {
            fs.writeFileSync(path.join(TRANSCRIPTS_DIR, transcriptFilename), htmlBuffer);
        }
        ticket.transcriptHtml = transcriptFilename;
    } catch (_) {}

    // Update ticket status
    ticket.status      = 'closed';
    ticket.closedBy    = interaction.user.id;
    ticket.closeReason = reason;
    ticket.closedAt    = new Date();
    await ticket.save();

    // Update channel: rename + remove user's send permission
    const member = guild.members.cache.get(ticket.userId);
    if (member) {
        await channel.permissionOverwrites.edit(member.id, { SendMessages: false }).catch(() => {});
    }
    await channel.setName(`closed-${channel.name.replace(/^(ticket|closed)-/, '')}`).catch(() => {});

    // Closure embed
    const closeEmbed = new EmbedBuilder()
        .setTitle('🔒 Ticket Closed')
        .setDescription(`This ticket was closed by <@${interaction.user.id}>.\n**Reason:** ${reason}`)
        .setColor(0xED4245)
        .setTimestamp();

    const reopenRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`ticket_reopen_${ticket._id}`)
            .setLabel('Reopen')
            .setEmoji('🔓')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(`ticket_delete_${ticket._id}`)
            .setLabel('Delete')
            .setEmoji('🗑️')
            .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
            .setCustomId(`ticket_transcript_${ticket._id}`)
            .setLabel('Transcript')
            .setEmoji('📄')
            .setStyle(ButtonStyle.Secondary)
    );

    await channel.send({ embeds: [closeEmbed], components: [reopenRow] });

    // Send transcript to log channel if configured
    const category = await TicketCategory.findById(ticket.categoryId);
    const logChannelId = category?.logChannel || category?.transcriptChannel;
    if (logChannelId && transcriptAttachment) {
        const logChannel = guild.channels.cache.get(logChannelId);
        if (logChannel) {
            const baseUrl = client.config?.DASHBOARD_CONFIG?.URL || '';
            const transcriptUrl = ticket.transcriptHtml ? `${baseUrl}/transcripts/${ticket.transcriptHtml}` : null;
            const logEmbed = new EmbedBuilder()
                .setTitle(`📋 Transcript – Ticket #${String(ticket.ticketNumber).padStart(4, '0')}`)
                .addFields(
                    { name: 'Opened by',  value: `<@${ticket.userId}>`,          inline: true },
                    { name: 'Closed by',  value: `<@${interaction.user.id}>`,    inline: true },
                    { name: 'Category',   value: category?.label || 'Unknown',   inline: true },
                    { name: 'Reason',     value: reason,                          inline: false },
                    ...(transcriptUrl ? [{ name: '🌐 Web Transcript', value: `[Open in browser](${transcriptUrl})`, inline: false }] : [])
                )
                .setColor(0x5865F2)
                .setTimestamp();
            await logChannel.send({ embeds: [logEmbed], files: [transcriptAttachment] }).catch(() => {});
        }
    }

    // DM user if enabled
    try {
        const ticketUser = await client.users.fetch(ticket.userId);
        const dmEmbed = new EmbedBuilder()
            .setTitle(`🔒 Your ticket was closed`)
            .setDescription(`Your ticket in **${guild.name}** has been closed by a staff member.\n**Reason:** ${reason}`)
            .setColor(0xED4245)
            .setTimestamp();
        await ticketUser.send({ embeds: [dmEmbed] });
    } catch (_) {}

    const reply = { content: '✅ Ticket closed.', flags: 64 };
    if (interaction.deferred) interaction.editReply(reply);
    else interaction.reply(reply);
}

module.exports = { generateTranscriptAndClose };

// ─────────────────────────────────────────────────────────────────────────────
// Main event listener
// ─────────────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
    const { customId, guild, user } = interaction;
    if (!customId) return;

    // ═══════════════════════════════════════════════════════════
    // A. PANEL BUTTON — open a ticket in a category
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('panel_open_')) {
        const categoryId = customId.replace('panel_open_', '');
        const category   = await TicketCategory.findById(categoryId);

        if (!category || !category.enabled) {
            return interaction.reply({ content: '❌ This category is currently unavailable.', flags: 64 });
        }

        // Check if user already has an open ticket in this category
        const existing = await Ticket.findOne({ guildId: guild.id, userId: user.id, categoryId: category._id, status: 'open' });
        if (existing) {
            const ch = guild.channels.cache.get(existing.channelId);
            return interaction.reply({
                content: `❌ You already have an open ticket in **${category.label}**: ${ch || '#deleted-channel'}`,
                flags: 64
            });
        }

        // Show modal
        return interaction.showModal(buildTicketModal(category));
    }

    // ═══════════════════════════════════════════════════════════
    // B. CLOSE BUTTON — ask for reason via modal
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('ticket_close_') &&
        !customId.startsWith('ticket_close_reason_') &&
        !customId.startsWith('ticket_close_confirm_') &&
        !customId.startsWith('ticket_close_cancel')) {

        const ticketId = customId.replace('ticket_close_', '');

        const modal = new ModalBuilder()
            .setCustomId(`ticket_close_reason_${ticketId}`)
            .setTitle('Close Ticket')
            .addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                        .setCustomId('close_reason')
                        .setLabel('Reason (optional)')
                        .setStyle(TextInputStyle.Paragraph)
                        .setRequired(false)
                        .setMaxLength(500)
                        .setPlaceholder('Resolved, no response, etc.')
                )
            );
        return interaction.showModal(modal);
    }

    // ═══════════════════════════════════════════════════════════
    // C. CLAIM / UNCLAIM
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('ticket_claim_')) {
        const ticketId = customId.replace('ticket_claim_', '');
        const ticket   = await Ticket.findById(ticketId);
        if (!ticket) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });
        if (ticket.claimedBy) {
            return interaction.reply({ content: `❌ This ticket is already claimed by <@${ticket.claimedBy}>.`, flags: 64 });
        }

        // Check if user is staff
        const category = await TicketCategory.findById(ticket.categoryId);
        const isStaff  = category?.staffRoles?.some(r => interaction.member.roles.cache.has(r))
                      || interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild);
        if (!isStaff) return interaction.reply({ content: '❌ Only staff can claim tickets.', flags: 64 });

        ticket.claimedBy = user.id;
        await ticket.save();

        const claimEmbed = new EmbedBuilder()
            .setDescription(`✋ Ticket claimed by <@${user.id}>`)
            .setColor(0x57F287);
        return interaction.reply({ embeds: [claimEmbed] });
    }

    if (interaction.isButton() && customId.startsWith('ticket_unclaim_')) {
        const ticketId = customId.replace('ticket_unclaim_', '');
        const ticket   = await Ticket.findById(ticketId);
        if (!ticket) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });
        ticket.claimedBy = null;
        await ticket.save();
        return interaction.reply({ content: '✅ Ticket unclaimed.', flags: 64 });
    }

    // ═══════════════════════════════════════════════════════════
    // D. REOPEN
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('ticket_reopen_')) {
        const ticketId = customId.replace('ticket_reopen_', '');
        const ticket   = await Ticket.findById(ticketId);
        if (!ticket || ticket.status !== 'closed') {
            return interaction.reply({ content: '❌ Ticket is not closed.', flags: 64 });
        }

        ticket.status    = 'open';
        ticket.closedBy  = null;
        ticket.closedAt  = null;
        await ticket.save();

        const channel = guild.channels.cache.get(ticket.channelId);
        if (channel) {
            // Restore user's send permission
            const member = guild.members.cache.get(ticket.userId);
            if (member) await channel.permissionOverwrites.edit(member.id, { SendMessages: true }).catch(() => {});

            // Rename back
            const newName = channel.name.replace(/^closed-/, 'ticket-');
            await channel.setName(newName).catch(() => {});

            const reopenEmbed = new EmbedBuilder()
                .setDescription(`🔓 Ticket reopened by <@${user.id}>`)
                .setColor(0x57F287);
            await channel.send({ embeds: [reopenEmbed] });
        }

        return interaction.reply({ content: '✅ Ticket reopened.', flags: 64 });
    }

    // ═══════════════════════════════════════════════════════════
    // E. DELETE (permanent)
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('ticket_delete_')) {
        const ticketId = customId.replace('ticket_delete_', '');
        const ticket   = await Ticket.findById(ticketId);
        if (!ticket) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });

        // Check if user is staff
        const category = await TicketCategory.findById(ticket.categoryId);
        const isStaff  = category?.staffRoles?.some(r => interaction.member.roles.cache.has(r))
                      || interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild);
        if (!isStaff) return interaction.reply({ content: '❌ Only staff can delete tickets.', flags: 64 });

        ticket.status = 'deleted';
        await ticket.save();

        const channel = guild.channels.cache.get(ticket.channelId);
        if (channel) {
            await channel.send({ content: '🗑️ This ticket will be deleted in 5 seconds...' });
            setTimeout(() => channel.delete().catch(() => {}), 5000);
        }
        // No interaction reply since channel is being deleted
    }

    // ═══════════════════════════════════════════════════════════
    // F. TRANSCRIPT
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('ticket_transcript_')) {
        await interaction.deferReply({ flags: 64 });
        const ticketId = customId.replace('ticket_transcript_', '');
        const ticket   = await Ticket.findById(ticketId);
        if (!ticket) return interaction.editReply({ content: '❌ Ticket not found.' });

        const channel = guild.channels.cache.get(ticket.channelId);
        if (!channel) return interaction.editReply({ content: '❌ Ticket channel no longer exists.' });

        try {
            const attachment = await createHtmlTranscript.createTranscript(channel, {
                filename: `transcript-${ticket.ticketNumber}.html`,
                poweredBy: false
            });
            return interaction.editReply({ content: '📄 Transcript generated:', files: [attachment] });
        } catch (err) {
            console.error('[ticketButtons] transcript error:', err);
            return interaction.editReply({ content: '❌ Failed to generate transcript.' });
        }
    }

    // ═══════════════════════════════════════════════════════════
    // G. STAFF PANEL — show control select menu
    // ═══════════════════════════════════════════════════════════
    if (interaction.isButton() && customId.startsWith('ticket_staff_panel_')) {
        const ticketId = customId.replace('ticket_staff_panel_', '');
        const ticket   = await Ticket.findById(ticketId);
        if (!ticket) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });

        const category = await TicketCategory.findById(ticket.categoryId);
        const isStaff  = category?.staffRoles?.some(r => interaction.member.roles.cache.has(r))
                      || interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild);
        if (!isStaff) return interaction.reply({ content: '❌ Only staff can access these controls.', flags: 64 });

        const options = [
            { label: 'Add User',      value: `add_${ticketId}`,        emoji: '➕', description: 'Grant a user access to this ticket' },
            { label: 'Remove User',   value: `remove_${ticketId}`,     emoji: '➖', description: 'Revoke a user\'s access to this ticket' },
            { label: 'Rename Ticket', value: `rename_${ticketId}`,     emoji: '✏️', description: 'Rename the ticket channel' },
            { label: 'Transcript',    value: `transcript_${ticketId}`, emoji: '📄', description: 'Generate an HTML transcript' },
        ];

        if (ticket.claimedBy) {
            options.push({ label: 'Unclaim Ticket', value: `unclaim_${ticketId}`, emoji: '🤚', description: 'Release your claim on this ticket' });
        }

        const select = new StringSelectMenuBuilder()
            .setCustomId(`ticket_staff_select_${ticketId}`)
            .setPlaceholder('Choose a staff action...')
            .addOptions(options);

        return interaction.reply({
            components: [new ActionRowBuilder().addComponents(select)],
            flags: 64
        });
    }

    // ═══════════════════════════════════════════════════════════
    // H. STAFF SELECT MENU actions
    // ═══════════════════════════════════════════════════════════
    if (interaction.isStringSelectMenu() && customId.startsWith('ticket_staff_select_')) {
        const [action, ticketId] = interaction.values[0].split('_');

        if (action === 'add') {
            const modal = new ModalBuilder()
                .setCustomId(`ticket_add_user_${ticketId}`)
                .setTitle('Add User to Ticket')
                .addComponents(
                    new ActionRowBuilder().addComponents(
                        new TextInputBuilder()
                            .setCustomId('user_id')
                            .setLabel('User ID or @mention')
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true)
                            .setPlaceholder('123456789012345678')
                    )
                );
            return interaction.showModal(modal);
        }

        if (action === 'remove') {
            const ticket  = await Ticket.findById(ticketId);
            const channel = guild.channels.cache.get(ticket?.channelId);
            if (!ticket || !channel) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });

            const addedMembers = ticket.addedUsers.map(id => guild.members.cache.get(id)).filter(Boolean);
            if (!addedMembers.length) return interaction.reply({ content: '❌ No manually added users to remove.', flags: 64 });

            const removeSelect = new StringSelectMenuBuilder()
                .setCustomId(`ticket_remove_user_select_${ticketId}`)
                .setPlaceholder('Select user to remove...')
                .addOptions(addedMembers.map(m => ({
                    label: m.user.tag,
                    value: m.id,
                    description: m.id
                })));

            return interaction.reply({ components: [new ActionRowBuilder().addComponents(removeSelect)], flags: 64 });
        }

        if (action === 'rename') {
            const modal = new ModalBuilder()
                .setCustomId(`ticket_rename_${ticketId}`)
                .setTitle('Rename Ticket')
                .addComponents(
                    new ActionRowBuilder().addComponents(
                        new TextInputBuilder()
                            .setCustomId('new_name')
                            .setLabel('New channel name')
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true)
                            .setMaxLength(100)
                            .setPlaceholder('e.g. vip-support')
                    )
                );
            return interaction.showModal(modal);
        }

        if (action === 'transcript') {
            await interaction.deferReply({ flags: 64 });
            const ticket  = await Ticket.findById(ticketId);
            const channel = guild.channels.cache.get(ticket?.channelId);
            if (!ticket || !channel) return interaction.editReply({ content: '❌ Ticket not found.' });

            try {
                const attachment = await createHtmlTranscript.createTranscript(channel, {
                    filename: `transcript-${ticket.ticketNumber}.html`,
                    poweredBy: false
                });
                return interaction.editReply({ content: '📄 Transcript generated:', files: [attachment] });
            } catch (err) {
                return interaction.editReply({ content: '❌ Failed to generate transcript.' });
            }
        }

        if (action === 'unclaim') {
            const ticket = await Ticket.findByIdAndUpdate(ticketId, { claimedBy: null }, { new: true });
            return interaction.reply({ content: '✅ Ticket unclaimed.', flags: 64 });
        }
    }

    // ═══════════════════════════════════════════════════════════
    // I. REMOVE USER SELECT MENU
    // ═══════════════════════════════════════════════════════════
    if (interaction.isStringSelectMenu() && customId.startsWith('ticket_remove_user_select_')) {
        const ticketId   = customId.replace('ticket_remove_user_select_', '');
        const removeId   = interaction.values[0];
        const ticket     = await Ticket.findById(ticketId);
        const channel    = guild.channels.cache.get(ticket?.channelId);
        if (!ticket || !channel) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });

        await channel.permissionOverwrites.delete(removeId).catch(() => {});
        await Ticket.findByIdAndUpdate(ticketId, { $pull: { addedUsers: removeId } });
        return interaction.reply({ content: `✅ Removed <@${removeId}> from this ticket.`, flags: 64 });
    }
});
