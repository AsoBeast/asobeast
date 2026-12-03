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
    "unnamedApp": {}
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
