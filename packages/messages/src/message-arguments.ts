export const MESSAGE_ARGUMENTS = {
  "alerts": {
    "rankFirst": {
      "app": "text",
      "keyword": "text",
      "position": "text"
    },
    "rankFirstInMarket": {
      "app": "text",
      "keyword": "text",
      "market": "text",
      "position": "text"
    },
    "unnamedApp": {},
    "competitorRatingJump": {
      "app": "text",
      "added": "text",
      "date": "text",
      "times": "text",
      "usual": "text"
    },
    "competitorRatingJumpFromNone": {
      "app": "text",
      "added": "text",
      "date": "text"
    },
    "funnelSpike": {
      "metric": "text",
      "app": "text",
      "times": "text",
      "date": "text"
    },
    "funnelSpikeInMarket": {
      "metric": "text",
      "app": "text",
      "times": "text",
      "market": "text",
      "date": "text"
    },
    "funnelSpikeFromNone": {
      "metric": "text",
      "app": "text",
      "value": "text",
      "date": "text"
    },
    "funnelSpikeFromNoneInMarket": {
      "metric": "text",
      "app": "text",
      "value": "text",
      "market": "text",
      "date": "text"
    },
    "funnelNewMarket": {
      "store": "text",
      "app": "text",
      "markets": "text",
      "date": "text",
      "value": "text"
    }
  },
  "mail": {
    "verificationSubject": {},
    "verificationHeading": {},
    "verificationMessage": {
      "address": "text"
    },
    "verificationButton": {},
    "verificationNotice": {
      "hours": "number"
    },
    "verificationFooter": {},
    "verificationFooterAtHost": {
      "host": "text"
    }
  }
} as const;
