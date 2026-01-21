/**
 * Buffer time (in milliseconds) used to compare event timestamps with summary timestamps.
 * This prevents false positives from timestamp precision issues when an event and summary
 * are created nearly simultaneously.
 */
export const SUMMARY_STALENESS_BUFFER_MS = 2000;

/**
 * Buffer time as a PostgreSQL interval string for use in SQL queries.
 */
export const SUMMARY_STALENESS_BUFFER_INTERVAL = "2 seconds";
