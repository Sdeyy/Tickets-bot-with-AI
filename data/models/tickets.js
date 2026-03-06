const { Schema, model } = require('mongoose');

const TicketSchema = new Schema({
    // Sequential ticket number within the guild
    ticketNumber: { type: Number, required: true },
    guildId: { type: String, required: true, index: true },
    channelId: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    username: { type: String, default: null },

    // References
    categoryId: { type: Schema.Types.ObjectId, ref: 'TicketCategory', default: null },
    panelId: { type: Schema.Types.ObjectId, ref: 'TicketPanel', default: null },

    // Status lifecycle: open → closed → deleted
    status: { type: String, enum: ['open', 'closed', 'deleted'], default: 'open' },

    // Staff actions
    claimedBy: { type: String, default: null },
    closedBy: { type: String, default: null },
    closeReason: { type: String, default: null },
    closedAt: { type: Date, default: null },

    // Users with manual access (added via /ticket add)
    addedUsers: { type: [String], default: [] },

    // Answers from the modal questions: [{ question, answer }]
    answers: [{
        question: String,
        answer: String,
        _id: false
    }],

    // HTML transcript (stored when ticket is closed)
    transcriptHtml: { type: String, default: null }
}, { timestamps: true });

module.exports = model('Ticket', TicketSchema);
