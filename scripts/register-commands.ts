import { REST, Routes } from "discord.js";
import { slashCommandDefinitions } from "../src/commands/definitions.js";
import { loadConfig } from "../src/config/env.js";

const config = loadConfig();
const rest = new REST().setToken(config.DISCORD_TOKEN);
await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: slashCommandDefinitions });
console.log(`Registered ${slashCommandDefinitions.length} slash commands.`);
