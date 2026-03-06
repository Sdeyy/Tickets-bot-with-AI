const { Schema, model } = require('mongoose');

const GuildSchema = new Schema({
    guildId: { type: String, required: true, unique: true },
    ticketCounter: { type: Number, default: 0 },
    settings: {
        // Channel where ticket transcripts are sent (global fallback)
        transcriptChannel: { type: String, default: null },
        // DM the user when their ticket is closed
        dmOnClose: { type: Boolean, default: true },
        // Max open tickets a single user can have across all categories
        globalMaxTickets: { type: Number, default: 5 },
        // Ticket name format tokens: {count}, {username}, {category}
        ticketNameFormat: { type: String, default: 'ticket-{count}' }
    }
}, { timestamps: true });

module.exports = model('Guild', GuildSchema);
