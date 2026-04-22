export interface ClusteringConfig {
  lookbackDays: number;
  recencyHalfLifeDays: number;
  minEventsForPersonalization: number;
  maxClusterCount: number;
  hourlySupportTarget: number;
  contextSupportTarget: number;
}

// Tune these values for research runs without touching selector logic.
export const CLUSTERING_CONFIG: ClusteringConfig = {
  // Short-memory defaults fit the app's 5-day study design better than a long horizon.
  lookbackDays: 5,
  recencyHalfLifeDays: 2,
  minEventsForPersonalization: 6,
  maxClusterCount: 2,
  hourlySupportTarget: 3,
  contextSupportTarget: 2,
};
