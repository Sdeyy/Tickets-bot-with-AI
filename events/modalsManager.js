/**
 * Handles all modal submissions for the ticket system.
 * Modal IDs used:
 *   ticket_create_<categoryId>           – ticket creation questions
 *   ticket_close_reason_<ticketId>       – staff entering close reason
 *   ticket_rename_<ticketId>             – rename channel
 *   ticket_add_user_<ticketId>           – manually add a user
 */
const client         = require('../index');
const { EmbedBuilder, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const TicketCategory = require('../data/models/TicketCategory');
const Ticket         = require('../data/models/tickets');
const Guild          = require('../data/models/Guild');
const { createTicketChannel } = require('./ticketCreate');
const { generateTranscriptAndClose } = require('./ticketButtons');

client.on('interactionCreate', async (interaction) => {
    if (!interaction.isModalSubmit()) return;
    const { customId, guild, user } = interaction;

    // ═══════════════════════════════════════════════════════════
    // 1. Ticket Creation
    // ═══════════════════════════════════════════════════════════
    if (customId.startsWith('ticket_create_')) {
        await interaction.deferReply({ flags: 64 });

        const categoryId = customId.replace('ticket_create_', '');
        const category   = await TicketCategory.findById(categoryId);
        if (!category || !category.enabled) {
            return interaction.editReply({ content: '❌ This ticket category is no longer available.' });
        }

        // Check if user already has an open ticket in this category
        const existing = await Ticket.findOne({ guildId: guild.id, userId: user.id, categoryId: category._id, status: 'open' });
        if (existing) {
            const ch = guild.channels.cache.get(existing.channelId);
            return interaction.editReply({ content: `❌ You already have an open ticket in this category: ${ch ? ch.toString() : '#deleted-channel'}` });
        }

        // Check global max tickets
        const guildDoc = await Guild.findOne({ guildId: guild.id });
        if (guildDoc?.settings?.globalMaxTickets) {
            const openCount = await Ticket.countDocuments({ guildId: guild.id, userId: user.id, status: 'open' });
            if (openCount >= guildDoc.settings.globalMaxTickets) {
                return interaction.editReply({ content: `❌ You have reached the maximum number of open tickets (**${guildDoc.settings.globalMaxTickets}**).` });
            }
        }

        // Collect answers from modal fields
        const answers = category.questions.map((q, i) => ({
            question: q.label,
            answer: interaction.fields.getTextInputValue(`q_${i}`) || ''
        }));

        try {
            const channel = await createTicketChannel(guild, user, category, answers, null);
            return interaction.editReply({ content: `✅ Your ticket has been opened: ${channel}` });
        } catch (err) {
            console.error('[modalsManager] createTicketChannel error:', err);
            return interaction.editReply({ content: '❌ Failed to create your ticket. Please contact a staff member.' });
        }
    }

    // ═══════════════════════════════════════════════════════════
    // 2. Close Ticket (with reason)
    // ═══════════════════════════════════════════════════════════
    if (customId.startsWith('ticket_close_reason_')) {
        const ticketId = customId.replace('ticket_close_reason_', '');
        const reason   = interaction.fields.getTextInputValue('close_reason') || 'No reason provided.';
        await interaction.deferReply({ flags: 64 });
        await generateTranscriptAndClose(interaction, ticketId, reason);
    }

    // ═══════════════════════════════════════════════════════════
    // 3. Rename Ticket
    // ═══════════════════════════════════════════════════════════
    if (customId.startsWith('ticket_rename_')) {
        const ticketId = customId.replace('ticket_rename_', '');
        const newName  = interaction.fields.getTextInputValue('new_name')
            .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '').slice(0, 100);

        const ticket = await Ticket.findById(ticketId);
        if (!ticket) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });

        const channel = guild.channels.cache.get(ticket.channelId);
        if (!channel)  return interaction.reply({ content: '❌ Channel not found.', flags: 64 });

        await channel.setName(newName).catch(() => {});
        return interaction.reply({ content: `✅ Channel renamed to **${newName}**.`, flags: 64 });
    }

    // ═══════════════════════════════════════════════════════════
    // 4. Add User to Ticket
    // ═══════════════════════════════════════════════════════════
    if (customId.startsWith('ticket_add_user_')) {
        const ticketId = customId.replace('ticket_add_user_', '');
        const userInput = interaction.fields.getTextInputValue('user_id').trim();

        const ticket = await Ticket.findById(ticketId);
        if (!ticket) return interaction.reply({ content: '❌ Ticket not found.', flags: 64 });

        const channel = guild.channels.cache.get(ticket.channelId);
        if (!channel)  return interaction.reply({ content: '❌ Channel not found.', flags: 64 });

        // Resolve user by ID or mention
        const userId = userInput.replace(/[<@!>]/g, '');
        const member = guild.members.cache.get(userId) || await guild.members.fetch(userId).catch(() => null);
        if (!member) return interaction.reply({ content: '❌ User not found in this server.', flags: 64 });

        await channel.permissionOverwrites.edit(member.id, {
            ViewChannel: true, SendMessages: true, ReadMessageHistory: true
        });
        await Ticket.findByIdAndUpdate(ticketId, { $addToSet: { addedUsers: member.id } });
        return interaction.reply({ content: `✅ Added ${member} to this ticket.`, flags: 64 });
    }
});
