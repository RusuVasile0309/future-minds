// Public surface of @fm/server — imported directly into Next.js routes.
export { sql } from "./database/db"
export { AuthService } from "./modules/auth/auth.service"
export { SettingsService } from "./modules/settings/settings.service"
export { ApplicationsService, ApplicationError } from "./modules/applications/applications.service"
export { FilesService } from "./modules/files/files.service"
export { ExportService } from "./modules/export/export.service"
export { RankingService, RankingError } from "./modules/ranking/ranking.service"
export { computeIncomePerMember, rankAll, INCOME_KEY, DEFAULT_INCOME_CONFIG } from "./modules/ranking/scoring"
export { StorageError, ALLOWED_DOC_TYPES } from "./lib/storage"
export { sendApplicationConfirmation } from "./lib/email"
export { sendPasswordResetEmail } from "./lib/password-reset-email"
export { AnalyticsService } from "./modules/analytics/analytics.service"
export { EmailsService, EmailError, BULK_EMAIL_BATCH_SIZE } from "./modules/emails/emails.service"

// Further service modules are re-exported here as they are added (users).
