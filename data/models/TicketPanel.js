const { Schema, model } = require('mongoose');

const PanelSchema = new Schema({
    guildId: { type: String, required: true, index: true },

    // Name for dashboard display
    name: { type: String, required: true },

    // Where the panel message lives (null = not deployed)
    channelId: { type: String, default: null },
    messageId: { type: String, default: null },

    // Panel embed configuration
    embed: {
        title: { type: String, default: '🎫 Support Center' },
        description: { type: String, default: 'Select a category below to open a ticket. Our staff team will assist you as soon as possible.' },
        color: { type: String, default: '#5865F2' },
        thumbnail: { type: String, default: null },
        image: { type: String, default: null },
        footer: { type: String, default: 'Misuse of the ticket system will result in sanctions.' },
        footerIcon: { type: String, default: null },
        timestamp: { type: Boolean, default: true }
    },

    // Ordered list of category IDs shown as buttons
    categories: [{ type: Schema.Types.ObjectId, ref: 'TicketCategory' }]
}, { timestamps: true });

module.exports = model('TicketPanel', PanelSchema);
