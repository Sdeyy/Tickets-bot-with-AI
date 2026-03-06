#!/usr/bin/env node
// -*- coding: utf-8 -*-

console.clear();

const { Client, GatewayIntentBits, Collection } = require('discord.js');
const fs   = require('fs');
const yaml = require('js-yaml');
const chalk = require('chalk');

// ── Discord client ───────────────────────────────────────────────────────────
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildModeration,
        GatewayIntentBits.GuildVoiceStates
    ]
});

// ── Global error handlers ────────────────────────────────────────────────────
process.on('unhandledRejection', (reason) => {
    console.error(chalk.red('[UNHANDLED REJECTION]'), reason);
});
process.on('uncaughtExceptionMonitor', (err) => {
    console.error(chalk.red('[MONITOR]'), err);
});
client.on('shardError', (err) => {
    console.error(chalk.red('[SHARD ERROR]'), err);
});

require('events').EventEmitter.defaultMaxListeners = 0;

// ── Attach config + command collection ──────────────────────────────────────
client.commands = new Collection();
client.config   = yaml.load(fs.readFileSync('data/settings/config.yml', 'utf8'));

// Export before loading handlers (handlers require this file)
module.exports = client;

// ── Load handlers in order ───────────────────────────────────────────────────
// database first, then commands, then events, then dashboard
const handlerOrder = ['database.js', 'commands.js', 'events.js'];
for (const handler of handlerOrder) {
    require(`./handlers/${handler}`)(client);
}

// Start web dashboard
require('./dashboard/index')(client);

client.login(client.config.BOT_CONFIG.TOKEN);