
export const PLAN_CONFIG = {
  trial: {
    name: "Free Trial",
    storageLimitBytes: 5 * 1024 ** 3,
    maxActiveGalleries: 1,
    features: {
      favourites: false,
      comments: false,
      zipDownloads: false,
      teamAccounts: false,
      analytics: false,
    },
  },

  basic: {
    name: "Basic",
    storageLimitBytes: 50 * 1024 ** 3,
    maxActiveGalleries: 10,
    features: {
      favourites: false,
      comments: false,
      zipDownloads: false,
      teamAccounts: false,
      analytics: false,
    },
  },

  pro: {
    name: "Pro",
    storageLimitBytes: 150 * 1024 ** 3,
    maxActiveGalleries: 25,
    features: {
      favourites: true,
      comments: true,
      zipDownloads: true,
      teamAccounts: false,
      analytics: false,
    },
  },

  studio: {
    name: "Studio",
    storageLimitBytes: 500 * 1024 ** 3,
    maxActiveGalleries: 100,
    features: {
      favourites: true,
      comments: true,
      zipDownloads: true,
      teamAccounts: true,
      analytics: true,
    },
  },
} as const;

export type PlanKey = keyof typeof PLAN_CONFIG;

export type PlanFeature = keyof
  (typeof PLAN_CONFIG)["trial"]["features"];
