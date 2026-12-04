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
    "funnelSpike": {
      "metric": "text",
      "app": "text",
      "times": "text",
      "scope": "text",
      "market": "text",
      "date": "text"
    },
    "funnelSpikeFromNone": {
      "metric": "text",
      "app": "text",
      "value": "text",
      "scope": "text",
      "market": "text",
      "date": "text"
    },
    "funnelNewMarket": {
      "app": "text",
      "markets": "text",
      "date": "text",
      "value": "text",
      "store": "text"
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
