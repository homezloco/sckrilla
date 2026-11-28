/**
 * Bait bodies for the honeypot trap (lib/honeypot.ts). Every value here is
 * fabricated — plausible to a scanner, useless to a human. The fake creds
 * are constants on purpose: if one ever shows up in a login attempt we
 * know exactly which bait file it came from.
 *
 * Conceptual port of rootwatch's server/services/honeypot-pages.ts.
 */

export const HP_SEEDS = {
  wpDbName: "sckrilla_wp",
  wpDbUser: "wp_sckr",
  wpDbPass: "Kx9#mPq2vL8rTz",
  mysqlRootPass: "r00t!4dB7xNq",
  adminUser: "wpadmin",
  adminPass: "Ch4ng3m3-2024!",
  awsKey: "AKIAIOSFODNN7EXAMPLE",
  awsSecret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  stripeTest: "sk_test_4eC39HqLyjWDarjtT1zdp7dc",
};

export function envFile(): string {
  return `APP_NAME=Sckrilla
APP_ENV=production
APP_KEY=base64:dGhlc2VhcmVmYWtlc2VlZHNub3RoaW5naXNyZWFs
APP_DEBUG=false
APP_URL=https://sckrilla.com

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=${HP_SEEDS.wpDbName}
DB_USERNAME=${HP_SEEDS.wpDbUser}
DB_PASSWORD=${HP_SEEDS.wpDbPass}

AWS_ACCESS_KEY_ID=${HP_SEEDS.awsKey}
AWS_SECRET_ACCESS_KEY=${HP_SEEDS.awsSecret}
AWS_DEFAULT_REGION=us-east-1

STRIPE_KEY=pk_live_51NXAMPLEfakefakefakefake
STRIPE_SECRET=${HP_SEEDS.stripeTest}

MAIL_MAILER=smtp
MAIL_HOST=smtp.mailgun.org
MAIL_USERNAME=postmaster@mg.sckrilla.com
MAIL_PASSWORD=mg-fake-p4ssw0rd
`;
}

export function gitConfigFile(): string {
  return `[core]
	repositoryformatversion = 0
	filemode = true
	bare = false
	logallrefupdates = true
[remote "origin"]
	url = https://github.com/homezloco/sckrilla.git
	fetch = +refs/heads/*:refs/remotes/origin/*
[branch "main"]
	remote = origin
	merge = refs/heads/main
`;
}

export function npmrcFile(): string {
  return `//registry.npmjs.org/:_authToken=npm_fAk36xAMPLEt0k3nn0tr34l000000
@homezloco:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=ghp_faket0k3nn0tr34l000000000000000
`;
}

export function pipConfFile(): string {
  return `[global]
index-url = https://pypi.org/simple
extra-index-url = https://deploy:${HP_SEEDS.wpDbPass}@pypi.sckrilla.com/simple
`;
}

export function wpConfigSource(): string {
  return `<?php
define( 'DB_NAME', '${HP_SEEDS.wpDbName}' );
define( 'DB_USER', '${HP_SEEDS.wpDbUser}' );
define( 'DB_PASSWORD', '${HP_SEEDS.wpDbPass}' );
define( 'DB_HOST', 'localhost' );
define( 'DB_CHARSET', 'utf8mb4' );
define( 'AUTH_KEY',         'f4k3-k3y-n0t-r34l' );
define( 'SECURE_AUTH_KEY',  'f4k3-k3y-n0t-r34l' );
define( 'LOGGED_IN_KEY',    'f4k3-k3y-n0t-r34l' );
define( 'NONCE_KEY',        'f4k3-k3y-n0t-r34l' );
$table_prefix = 'wp_';
define( 'WP_DEBUG', false );
require_once ABSPATH . 'wp-settings.php';
`;
}

export function errorLogFile(): string {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "-");
  return `[${d} 03:12:44 UTC] PHP Warning:  mysqli_connect(): (HY000/1045): Access denied for user '${HP_SEEDS.wpDbUser}'@'localhost' (using password: YES) in /var/www/html/wp-includes/wp-db.php on line 1988
[${d} 03:12:44 UTC] PHP Fatal error:  Uncaught Error: Call to undefined function wp_cache_get() in /var/www/html/wp-content/object-cache.php:12
[${d} 04:58:01 UTC] PHP Deprecated:  Function creation_function() is deprecated in /var/www/html/wp-content/themes/sckrilla/functions.php on line 214
`;
}

export function backupSqlFile(): string {
  return `-- MySQL dump 10.13  Distrib 8.0.36, for Linux (x86_64)
-- Host: localhost    Database: ${HP_SEEDS.wpDbName}
CREATE TABLE \`wp_users\` (
  \`ID\` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  \`user_login\` varchar(60) NOT NULL DEFAULT '',
  \`user_pass\` varchar(255) NOT NULL DEFAULT '',
  \`user_email\` varchar(100) NOT NULL DEFAULT '',
  PRIMARY KEY (\`ID\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO \`wp_users\` VALUES (1,'${HP_SEEDS.adminUser}','$P$BFAKEHASHn0tr34lh4sh0000000000000','admin@sckrilla.com');
`;
}

const WP_HEAD = `<meta name="viewport" content="width=device-width" />
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="robots" content="noindex,nofollow" />`;

export function wpLoginPage(): string {
  return `<!DOCTYPE html>
<html lang="en-US">
<head>${WP_HEAD}
<title>Log In &lsaquo; Sckrilla &#8212; WordPress</title>
<link rel="stylesheet" href="/wp-admin/css/login.min.css?ver=6.5.4" type="text/css" media="all" />
</head>
<body class="login no-js login-action-login wp-core-ui locale-en-us">
<div id="login">
<h1><a href="https://wordpress.org/">Powered by WordPress</a></h1>
<form name="loginform" id="loginform" action="/wp-login.php" method="post">
<p>
<label for="user_login">Username or Email Address</label>
<input type="text" name="log" id="user_login" class="input" value="" size="20" autocapitalize="off" autocomplete="username" />
</p>
<div class="user-pass-wrap">
<label for="user_pass">Password</label>
<div class="wp-pwd">
<input type="password" name="pwd" id="user_pass" class="input password-input" value="" size="20" autocomplete="current-password" />
</div>
</div>
<p class="forgetmenot"><input name="rememberme" type="checkbox" id="rememberme" value="forever" /> <label for="rememberme">Remember Me</label></p>
<p class="submit">
<input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Log In" />
<input type="hidden" name="redirect_to" value="/wp-admin/" />
<input type="hidden" name="testcookie" value="1" />
</p>
</form>
<p id="nav"><a href="/wp-login.php?action=lostpassword">Lost your password?</a></p>
<p id="backtoblog"><a href="/">&larr; Go to Sckrilla</a></p>
</div>
</body>
</html>`;
}

export function wpAdminPage(): string {
  return `<!DOCTYPE html>
<html lang="en-US">
<head>${WP_HEAD}
<title>Dashboard &lsaquo; Sckrilla &#8212; WordPress</title>
</head>
<body class="wp-admin wp-core-ui no-js index-php auto-fold admin-bar">
<div id="wpwrap">
<div id="adminmenumain"><div id="adminmenuwrap"><ul id="adminmenu">
<li class="wp-menu-top"><a href="/wp-admin/index.php">Dashboard</a></li>
<li class="wp-menu-top"><a href="/wp-admin/edit.php">Posts</a></li>
<li class="wp-menu-top"><a href="/wp-admin/upload.php">Media</a></li>
<li class="wp-menu-top"><a href="/wp-admin/plugins.php">Plugins</a></li>
<li class="wp-menu-top"><a href="/wp-admin/users.php">Users</a></li>
<li class="wp-menu-top"><a href="/wp-admin/options-general.php">Settings</a></li>
</ul></div></div>
<div id="wpcontent"><div id="wpbody"><div id="wpbody-content">
<div class="wrap"><h1>Dashboard</h1>
<div id="welcome-panel" class="welcome-panel">
<div class="welcome-panel-content">
<h2>Welcome to WordPress!</h2>
<p class="about-description">We&#8217;ve assembled some links to get you started:</p>
<ul>
<li><a href="/wp-admin/options-general.php">Manage your site settings</a></li>
<li><a href="/wp-admin/post-new.php">Write your first blog post</a></li>
<li><a href="/wp-admin/themes.php">Change your theme</a></li>
</ul>
</div></div></div>
</div></div></div>
</div>
</body>
</html>`;
}

export function wpJsonUsers(): string {
  return JSON.stringify([
    {
      id: 1,
      name: HP_SEEDS.adminUser,
      url: "",
      description: "",
      link: "https://sckrilla.com/author/wpadmin/",
      slug: HP_SEEDS.adminUser,
    },
  ]);
}

export function xmlrpcResponse(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<methodResponse>
  <fault>
    <value>
      <struct>
        <member><name>faultCode</name><value><int>403</int></value></member>
        <member><name>faultString</name><value><string>Incorrect username or password.</string></value></member>
      </struct>
    </value>
  </fault>
</methodResponse>`;
}

export function wpReadmeHtml(): string {
  return `<!DOCTYPE html>
<html><head><title>WordPress &#8250; ReadMe</title>${WP_HEAD}</head>
<body><h1 id="logo">WordPress</h1>
<p>Welcome. WordPress is a very special project to me. Every developer and contributor adds something unique to the mix, and together we create something beautiful that I&#8217;m proud to be a part of.</p>
<p>Version 6.5.4</p>
</body></html>`;
}

export function wpLicenseTxt(): string {
  return `WordPress - Web publishing software

Copyright 2011-2024 by the contributors

This program is free software; you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation; either version 2 of the License, or
(at your option) any later version.
`;
}

export function pluginReadme(slug: string): string {
  return `=== ${slug} ===
Contributors: sckrilla-dev
Tags: utilities, admin
Requires at least: 5.0
Tested up to: 6.4.2
Stable tag: 2.1.7
License: GPLv2 or later

A lightweight utility plugin.

== Changelog ==

= 2.1.7 =
* Fix: sanitize option names on save
* Maintenance release
`;
}

export function themeStyle(slug: string): string {
  return `/*
Theme Name: ${slug}
Theme URI: https://example.com/themes/${slug}
Author: sckrilla-dev
Version: 1.4.2
License: GNU General Public License v2 or later
Text Domain: ${slug}
*/
`;
}

export function pluginEndpointJson(slug: string): string {
  return JSON.stringify({
    success: false,
    data: { code: "invalid_nonce", message: "Security check failed.", plugin: slug },
  });
}

export function phpinfoPage(): string {
  return `<!DOCTYPE html>
<html><head><title>phpinfo()</title>${WP_HEAD}
<style type="text/css">
body { background-color: #fff; color: #222; font-family: sans-serif; }
table { border-collapse: collapse; border: 0; width: 934px; }
td, th { border: 1px solid #000; font-size: 75%; vertical-align: baseline; padding: 4px 5px; }
h1 { font-size: 150%; } h2 { font-size: 125%; }
.e { background-color: #ccf; font-weight: bold; }
.v { background-color: #ddd; }
</style></head>
<body><div class="center">
<table>
<tr class="h"><td><h1 class="p">PHP Version 8.2.15</h1></td></tr>
</table>
<table>
<tr><td class="e">System</td><td class="v">Linux web-01 6.5.0-41-generic #41-Ubuntu SMP x86_64</td></tr>
<tr><td class="e">Build Date</td><td class="v">Feb 12 2024 09:12:03</td></tr>
<tr><td class="e">Server API</td><td class="v">FPM/FastCGI</td></tr>
<tr><td class="e">Document Root</td><td class="v">/var/www/html</td></tr>
<tr><td class="e">Loaded Configuration File</td><td class="v">/etc/php/8.2/fpm/php.ini</td></tr>
<tr><td class="e">allow_url_include</td><td class="v">Off</td></tr>
<tr><td class="e">disable_functions</td><td class="v"><i>no value</i></td></tr>
<tr><td class="e">open_basedir</td><td class="v"><i>no value</i></td></tr>
</table>
<h2><a name="module_mysqlnd">mysqlnd</a></h2>
<table>
<tr><td class="e">Version</td><td class="v">mysqlnd 8.2.15</td></tr>
</table>
</div></body></html>`;
}

export function adminLoginPage(title = "Administration Login"): string {
  return `<!DOCTYPE html>
<html><head><title>${title}</title>${WP_HEAD}
<style type="text/css">
body { font-family: -apple-system, sans-serif; background: #f0f0f1; }
#login { width: 320px; margin: 8% auto; padding: 26px 24px; background: #fff; border: 1px solid #c3c4c7; }
input[type=text], input[type=password] { width: 100%; padding: 6px; margin: 4px 0 16px; border: 1px solid #8c8f94; }
.button { background: #2271b1; border: none; color: #fff; padding: 8px 14px; cursor: pointer; }
</style></head>
<body><div id="login">
<h1>${title}</h1>
<form method="post" action="">
<p>Username<br /><input type="text" name="username" autocomplete="username" /></p>
<p>Password<br /><input type="password" name="password" autocomplete="current-password" /></p>
<p><input type="submit" class="button" value="Log in" /></p>
</form>
</div></body></html>`;
}

export function secrets403Page(): string {
  return `<!DOCTYPE html>
<html><head><title>403 Forbidden</title></head>
<body><h1>Forbidden</h1>
<p>You don't have permission to access this resource.</p>
<hr><address>Apache/2.4.58 (Ubuntu) Server at sckrilla.com Port 443</address>
</body></html>`;
}
