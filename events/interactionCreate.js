const { Collection, InteractionType, PermissionBitField } = require('discord.js');
const ms = require('ms');
const client = require('..');

const cooldowns = new Collection();

// Handles only CHAT_INPUT (slash) commands.
// Buttons, select menus and modals are handled by their own files.
client.on('interactionCreate', async (interaction) => {
    // ── Autocomplete ───────────────────────────────────────────────────────
    if (interaction.isAutocomplete()) {
        const command = client.commands.get(interaction.commandName);
        if (command?.autocomplete) {
            try { await command.autocomplete(client, interaction); } catch (_) {}
        }
        return;
    }

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(interaction.commandName);
    if (!command) return;

    try {
        // ── Permission checks ──────────────────────────────────────────
        if (command.userPerms) {
            if (!interaction.memberPermissions.has(PermissionBitField.resolve(command.userPerms))) {
                return interaction.reply({ content: `❌ You need the \`${command.userPerms}\` permission to use this command.`, flags: 64 });
            }
        }
        if (command.botPerms) {
            const botMember = interaction.guild.members.cache.get(client.user.id);
            if (!botMember.permissions.has(PermissionBitField.resolve(command.botPerms))) {
                return interaction.reply({ content: `❌ I need the \`${command.botPerms}\` permission to execute this command.`, flags: 64 });
            }
        }

        // ── Cooldown check ─────────────────────────────────────────────
        const cooldownKey = `${command.name}-${interaction.user.id}`;
        if (command.cooldown) {
            const cooldownMs = ms(command.cooldown);
            if (cooldowns.has(cooldownKey)) {
                const remaining = cooldowns.get(cooldownKey) - Date.now();
                if (remaining > 0) {
                    return interaction.reply({ content: `⏳ Please wait **${ms(remaining, { long: true })}** before using \`/${command.name}\` again.`, flags: 64 });
                }
            }
            await command.run(client, interaction);
            cooldowns.set(cooldownKey, Date.now() + cooldownMs);
            setTimeout(() => cooldowns.delete(cooldownKey), cooldownMs);
        } else {
            await command.run(client, interaction);
        }
    } catch (err) {
        console.error('[interactionCreate]', err);
        const msg = { content: '❌ An unexpected error occurred while executing this command.', flags: 64 };
        if (interaction.replied || interaction.deferred) interaction.followUp(msg);
        else interaction.reply(msg);
    }
});

