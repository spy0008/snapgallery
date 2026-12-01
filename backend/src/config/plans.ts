export const PLAN_CONFIG = {
  trial: {
    name: "Free Trial",
    storageLimitBytes: 5 * 1024 ** 3,
    maxActiveGalleries: 1,
  },

  basic: {
    name: "Basic",
    storageLimitBytes: 50 * 1024 ** 3,
    maxActiveGalleries: 10,
  },

  pro: {
    name: "Pro",
    storageLimitBytes: 150 * 1024 ** 3,
    maxActiveGalleries: 25,
  },

  studio: {
    name: "Studio",
    storageLimitBytes: 500 * 1024 ** 3,
    maxActiveGalleries: 100,
  },
} as const;

export type PlanKey = keyof typeof PLAN_CONFIG;