// Believer MD v3 - Auto Owner + Public/Private Mode
import makeWASocket, { useMultiFileAuthState, Browsers, DisconnectReason } from "@whiskeysockets/baileys";
import fs from "fs";
import pino from "pino";
import axios from "axios";
import qrcode from "qrcode";

const prefix = ".";
let ownerNumber = null; // Auto-set first connected account
let isBotActive = true;
let mode = "private"; // default: only owner can use commands
const startTime = Date.now();

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState("session");
    const sock = makeWASocket({
        printQRInTerminal: false,
        browser: Browsers.macOS("BelieverMD"),
        auth: state,
        logger: pino({ level: "silent" })
    });

    // Show PNG QR code
    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr, user } = update;
        if (qr) {
            console.log("📸 Scan QR Code to link WhatsApp:");
            await qrcode.toFile("qr.png", qr);
            console.log("✅ QR saved as qr.png (Replit Files tab)");
        }
        if (connection === "close") {
            const reason = lastDisconnect?.error?.output?.statusCode;
            if (reason === DisconnectReason.loggedOut) {
                console.log("❌ Logged out. Delete session folder to relogin.");
            } else {
                console.log("🔁 Reconnecting...");
                startBot();
            }
        } else if (connection === "open") {
            console.log("✅ Believer MD connected successfully!");
            if (!ownerNumber) {
                ownerNumber = sock.user.id.split(":")[0];
                console.log(`👑 Owner set automatically: ${ownerNumber}`);
            }
        }
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("messages.upsert", async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const from = msg.key.remoteJid;
        const type = Object.keys(msg.message)[0];
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || "";
        const command = text.startsWith(prefix) ? text.slice(1).trim().split(" ")[0].toLowerCase() : null;
        const args = text.split(" ").slice(1);

        if (!command && text) {
            await sock.sendMessage(from, { text: "💡 Type *.help* to see my full command menu." });
            return;
        }

        // Check access
        const isOwner = sock.user.id.split(":")[0] === ownerNumber;
        if (mode === "private" && !isOwner && command && command !== "help") {
            await sock.sendMessage(from, { text: "🚫 Access denied. Only the owner can use this bot." });
            return;
        }

        switch (command) {
            case "help":
                await sock.sendMessage(from, {
                    text: `🌟 *Believer MD Command Menu* 🌟

1️⃣ *.on / *.off* — Turn the bot on/off
2️⃣ *.save* — Save view-once media to your DM
3️⃣ *.status* — Save current WhatsApp statuses
4️⃣ *.search <query>* — Search the web for anything
5️⃣ *.runtime* — Check bot uptime
6️⃣ *.ping* — Test bot response
7️⃣ *.setmode <private/public>* — Change bot access mode
8️⃣ *.mode* — Show current mode

⚡ Use these commands wisely.`
                });
                break;

            case "on":
                isBotActive = true;
                await sock.sendMessage(from, { text: "✅ Bot activated!" });
                break;

            case "off":
                isBotActive = false;
                await sock.sendMessage(from, { text: "🛑 Bot deactivated." });
                break;

            case "runtime":
                const uptime = Date.now() - startTime;
                const hrs = Math.floor(uptime / 3600000);
                const mins = Math.floor((uptime % 3600000) / 60000);
                const secs = Math.floor((uptime % 60000) / 1000);
                await sock.sendMessage(from, { text: `🕒 Runtime: ${hrs}h ${mins}m ${secs}s` });
                break;

            case "ping":
                await sock.sendMessage(from, { text: "🏓 Pong! I'm active and responding." });
                break;

            case "search":
                if (args.length < 1) {
                    await sock.sendMessage(from, { text: "🔍 Usage: .search <query>" });
                    return;
                }
                try {
                    const query = args.join(" ");
                    const res = await axios.get(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json`);
                    const results = res.data?.RelatedTopics?.slice(0, 5) || [];
                    if (results.length === 0) {
                        await sock.sendMessage(from, { text: "❌ No results found." });
                        return;
                    }
                    const links = results.map(r => `🔗 ${r.Text}\n${r.FirstURL}`).join("\n\n");
                    await sock.sendMessage(from, { text: `🌐 Top search results for: *${query}*\n\n${links}` });
                } catch (err) {
                    await sock.sendMessage(from, { text: "⚠️ Error fetching search results." });
                }
                break;

            case "setmode":
                if (!args[0] || !["private","public"].includes(args[0].toLowerCase())) {
                    await sock.sendMessage(from, { text: "⚠️ Usage: .setmode <private/public>" });
                    return;
                }
                mode = args[0].toLowerCase();
                await sock.sendMessage(from, { text: `🌍 Bot mode changed to: *${mode}*` });
                break;

            case "mode":
                await sock.sendMessage(from, { text: `🌐 Current bot mode: *${mode}*` });
                break;

            default:
                if (command) await sock.sendMessage(from, { text: "🤖 Unknown command. Type *.help* for assistance." });
        }
    });
}

startBot();