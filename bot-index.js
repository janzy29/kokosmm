// Mode terpisah (opsional): jalankan bot sebagai proses sendiri. Set ENABLE_BOT=false pada server web agar tidak bentrok.
const telegram = require("./backend-jobs-telegram.js");
telegram.startManager({ mode: "standalone" });
process.on("SIGINT", async () => { await telegram.shutdown(); process.exit(0); });
