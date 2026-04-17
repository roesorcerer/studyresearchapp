export interface ClusteringConfig {
  lookbackDays: number;
  recencyHalfLifeDays: number;
  minEventsForPersonalization: number;
  maxClusterCount: number;
}

// Tune these values for research runs without touching selector logic.
export const CLUSTERING_CONFIG: ClusteringConfig = {
  lookbackDays: 30,
  recencyHalfLifeDays: 14,
  minEventsForPersonalization: 8,
  maxClusterCount: 3,
};
