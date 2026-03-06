const mongoose = require('mongoose');
const chalk = require('chalk');

module.exports = async (client) => {
    try {
        mongoose.set('strictQuery', false);
        await mongoose.connect(client.config.BOT_CONFIG.MONGO_URI);
        console.log(chalk.bold('[Database]' + chalk.green.bold` Connected to MongoDB successfully.`));
    } catch (err) {
        console.error(chalk.bold('[Database]' + chalk.red.bold` Failed to connect to MongoDB:`), err);
        process.exit(1);
    }
};
