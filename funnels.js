// One onboarding funnel per Client Success Manager, served at /<key> (e.g. /lloyd).
//
// lobbyShort / lobbyLong: Roam booking pages for this rep's onboarding call.
//   Visitors on Sun–Tue (US Eastern) get lobbyShort (set to 3 days minimum notice in Roam),
//   Wed–Sat get lobbyLong (5 days minimum notice). Either way the earliest bookable slot
//   is 3 business days out. Until the two onboarding pages exist, both point at the rep's
//   default Roam page.
// videoUrl: YouTube link or a direct .mp4 URL. Empty = placeholder video.
module.exports = {
  defaultFunnel: "lloyd",
  shared: {
    brand: "Client onboarding",
    businessDays: 3,
    videoUrl: "",
    placeholderSeconds: 20,
  },
  funnels: {
    lloyd: {
      repName: "Lloyd",
      repFull: "Lloyd Howarth",
      lobbyShort: "https://ro.am/lloyd-howarth/",
      lobbyLong: "https://ro.am/lloyd-howarth/",
    },
    colin: {
      repName: "Colin",
      repFull: "Colin Davis",
      lobbyShort: "https://ro.am/colin-davis/",
      lobbyLong: "https://ro.am/colin-davis/",
    },
  },
};
