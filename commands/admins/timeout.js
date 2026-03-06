const Discord = require("discord.js");
const ms = require("ms");

module.exports = {
    name: "timeout",
    description: "Timeout a user",
    options: [
        {
            name: "user",
            description: "user to timeout",
            type: Discord.ApplicationCommandOptionType.User,
            required: true
        },
        {
            name: "duration",
            description: "duration of the timeout (e.g., 10m, 1h, 1d)",
            type: Discord.ApplicationCommandOptionType.String,
            required: true,
            choices: [
                {
                    name: "1 minute",
                    value: "1m"
                },
                {
                    name: "5 minutes",
                    value: "5m"
                },
                {
                    name: "10 minutes",
                    value: "10m"
                },
                {
                    name: "1 hour",
                    value: "1h"
                },
                {
                    name: "1 day",
                    value: "1d"
                },
                {
                    name: "1 week",
                    value: "7d"
                }
            ]
        }
    ],

    run: async (client, interaction, args) => {

        if (!interaction.member.permissions.has(Discord.PermissionFlagsBits.ModerateMembers)) {
            return interaction.reply({
                content: "❌ You don't have permission to moderate members.",
                flags: 64
            });
        }

        const user = interaction.options.getUser("user");
        const duration = interaction.options.getString("duration");
        const member = interaction.guild.members.cache.get(user.id);

        if (!member) {
            return interaction.reply({
                content: "❌ User not found in this guild.",
                flags: 64
            });
        }

        member.timeout(ms(duration)).then(() => {
            interaction.reply({
                content: `✅ ${user.tag} has been timed out for ${duration}.`
            });
        }).catch(err => {
            console.error(err);
            interaction.reply({
                content: "❌ Failed to timeout the user. Make sure I have the correct permissions and the duration is valid.",
                flags: 64
            });
        })
    }
}