/** This copy's public address. Only Vercel sets it; elsewhere it stays undefined so we never publish a wrong canonical. */
export const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
