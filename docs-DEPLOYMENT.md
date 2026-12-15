# Deployment outline

- Deploy on a supported Linux VPS.
- Run PostgreSQL with backups and restricted network access.
- Set production environment variables through the host secret manager.
- Run `npm ci`, `npm run prisma:generate`, and `npx prisma migrate deploy`.
- Run the API using a process manager such as systemd or PM2.
- Put Nginx in front with HTTPS enabled.
- Restrict database access to the application host.
- Configure log rotation, uptime monitoring, database backups, and restore drills.
- Configure Telegram bot as a separate process.
- Add payment webhooks only after signature verification and idempotency tests are implemented.
