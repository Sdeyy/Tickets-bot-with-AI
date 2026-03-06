const client = require('../index');
const chalk  = require('chalk');
const Ticket = require('../data/models/tickets');

client.once('clientReady', () => {
    console.log(chalk.bold('[Client]' + chalk.green.bold` Logged in as ${client.user.tag}`));
    client.user.setPresence({
        activities: [{ name: '/ticket | Ticket Tool', type: 3 }],
        status: 'online'
    });
});
