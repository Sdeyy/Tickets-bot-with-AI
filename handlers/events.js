const fs = require('fs');
const chalk = require('chalk');

module.exports = (client) => {
    const files = fs.readdirSync('./events').filter((f) => f.endsWith('.js'));
    for (const file of files) {
        require(`../events/${file}`);
    }
    console.log(chalk.bold('[Client]' + chalk.green.bold` Loaded ${files.length} event(s): ${files.join(', ')}`));
};
