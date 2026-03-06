const { Schema, model } = require('mongoose');

const CommandConfigSchema = new Schema({
    enabled:          { type: Boolean, default: true },
    staffOnly:        { type: Boolean, default: false },
    allowedChannels:  { type: [String], default: [] },
    disabledChannels: { type: [String], default: [] },
    allowedRoles:     { type: [String], default: [] },
    disabledRoles:    { type: [String], default: [] },
}, { _id: false });

const GuildSchema = new Schema({
    guildId: { type: String, required: true, unique: true },
    ticketCounter: { type: Number, default: 0 },
    settings: {
        transcriptChannel: { type: String, default: null },
        dmOnClose:         { type: Boolean, default: true },
        globalMaxTickets:  { type: Number, default: 5 },
        ticketNameFormat:  { type: String, default: 'ticket-{count}' }
    },
    commandConfigs: { type: Map, of: CommandConfigSchema, default: {} }
}, { timestamps: true });

module.exports = model('Guild', GuildSchema);
