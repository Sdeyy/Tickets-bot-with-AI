const { Schema, model } = require('mongoose');

const QuestionSchema = new Schema({
    label: { type: String, required: true, maxlength: 45 },
    placeholder: { type: String, default: '' },
    style: { type: String, enum: ['short', 'paragraph'], default: 'paragraph' },
    required: { type: Boolean, default: true },
    minLength: { type: Number, default: 1 },
    maxLength: { type: Number, default: 1000 }
}, { _id: false });

const EmbedFieldSchema = new Schema({
    name: String,
    value: String,
    inline: { type: Boolean, default: false }
}, { _id: false });

const CategorySchema = new Schema({
    guildId: { type: String, required: true, index: true },

    // Button appearance
    label: { type: String, required: true },
    emoji: { type: String, default: '🎫' },
    description: { type: String, default: '' },
    buttonStyle: { type: String, enum: ['Primary', 'Secondary', 'Success', 'Danger'], default: 'Primary' },

    // Discord settings
    categoryChannel: { type: String, default: null },   // Discord category channel ID
    logChannel: { type: String, default: null },         // Log channel for this category
    transcriptChannel: { type: String, default: null },  // Where transcripts go

    // Access control
    staffRoles: { type: [String], default: [] },   // Roles that can see/manage tickets
    mentionRoles: { type: [String], default: [] }, // Roles pinged on ticket open
    viewerRoles: { type: [String], default: [] },  // Roles that can view but not manage

    // Ticket behaviour
    ticketNameFormat: { type: String, default: 'ticket-{count}' },
    maxTicketsPerUser: { type: Number, default: 1 },
    autoCloseHours: { type: Number, default: 0 }, // 0 = disabled

    // Opening message embed
    openMessage: {
        title: { type: String, default: 'Support Ticket' },
        description: { type: String, default: 'Thank you for creating a ticket. Please describe your issue and a staff member will assist you shortly.' },
        color: { type: String, default: '#5865F2' },
        thumbnail: { type: String, default: null },
        image: { type: String, default: null },
        footer: { type: String, default: null },
        fields: { type: [EmbedFieldSchema], default: [] }
    },

    // Modal questions (max 5)
    questions: { type: [QuestionSchema], default: [] },

    // Enabled/disabled
    enabled: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = model('TicketCategory', CategorySchema);
