/**
 * Dashboard – Express application entry point
 * Configures middleware, passport OAuth2, and mounts routes.
 */
const express        = require('express');
const session        = require('express-session');
const passport       = require('passport');
const DiscordStrategy = require('passport-discord').Strategy;
const path           = require('path');
const chalk          = require('chalk');

module.exports = (client) => {
    const cfg  = client.config.DASHBOARD_CONFIG;
    const bcfg = client.config.BOT_CONFIG;
    const app  = express();

    const ejsLayouts = require('express-ejs-layouts');

    // ── View engine ──────────────────────────────────────────────────────────
    app.set('view engine', 'ejs');
    app.set('views', path.join(__dirname, 'views'));
    app.use(ejsLayouts);
    app.set('layout', 'layout'); // uses views/layout.ejs

    // ── Static files ─────────────────────────────────────────────────────────
    app.use(express.static(path.join(__dirname, 'public')));

    // ── Body parsers ─────────────────────────────────────────────────────────
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    // ── Session ───────────────────────────────────────────────────────────────
    app.use(session({
        secret: cfg.SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 } // 7 days
    }));

    // ── Passport ─────────────────────────────────────────────────────────────
    passport.use(new DiscordStrategy({
        clientID:     bcfg.BOT_ID,
        clientSecret: cfg.CLIENT_SECRET,
        callbackURL:  `${cfg.URL}/auth/discord/callback`,
        scope:        ['identify', 'guilds']
    }, (_accessToken, _refreshToken, profile, done) => done(null, profile)));

    passport.serializeUser((user, done)  => done(null, user));
    passport.deserializeUser((user, done) => done(null, user));

    app.use(passport.initialize());
    app.use(passport.session());

    // ── Pass client + config to every view ───────────────────────────────────
    app.use((req, res, next) => {
        res.locals.client    = client;
        res.locals.user      = req.user || null;
        res.locals.cfg       = cfg;
        res.locals.req       = req;      // expose req for flash messages
        res.locals.botName   = client.user?.username || 'Ticket Bot';
        res.locals.botAvatar = client.user?.displayAvatarURL({ size: 64, dynamic: true }) || '';
        res.locals.userMap   = {}; // default – overridden by routes that resolve usernames
        // Defaults so partials don't throw when guild-specific pages haven't set them
        if (!('guildId'    in res.locals)) res.locals.guildId   = undefined;
        if (!('botGuild'   in res.locals)) res.locals.botGuild  = undefined;
        if (!('activePage' in res.locals)) res.locals.activePage = '';
        if (!('title'      in res.locals)) res.locals.title      = '';
        next();
    });

    // ── Routes ────────────────────────────────────────────────────────────────
    require('./routes')(app, client, passport);

    // ── 404 ───────────────────────────────────────────────────────────────────
    app.use((req, res) => res.status(404).render('error', { code: 404, message: 'Page not found.' }));

    // ── Error handler ─────────────────────────────────────────────────────────
    app.use((err, req, res, next) => {
        console.error('[Dashboard]', err);
        res.status(500).render('error', { code: 500, message: 'Internal server error.' });
    });

    // ── Listen ────────────────────────────────────────────────────────────────
    const PORT = cfg.PORT || 5555;
    app.listen(PORT, () => {
        console.log(chalk.bold('[Dashboard]' + chalk.green.bold` Running on ${cfg.URL} (port ${PORT})`));
    });
};
