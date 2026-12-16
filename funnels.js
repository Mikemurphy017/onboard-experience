// One onboarding funnel per Client Success Manager, served at /<key> (e.g. /lloyd).
//
// roam: the rep's Roam booking page (handle = the part after ro.am/, slug = "" for their
//   default page). The funnel reads open times from Roam's public booking API, shows only
//   slots at least `businessDays` business days out (US Eastern), and books the chosen slot.
//   This needs "AI agents can book" enabled on that Roam booking page; if it's off, the
//   funnel falls back to embedding the page at lobbyShort/lobbyLong.
// lobbyShort / lobbyLong: fallback booking pages. Sun–Tue visitors get lobbyShort, Wed–Sat
//   get lobbyLong (set to 3 and 5 days minimum notice in Roam to keep the same window).
// videoUrl: YouTube link, a direct .mp4 URL, or a file in media/ ("/media/x.mp4"). Empty = placeholder video.
// videoPoster: still shown before an .mp4 plays.
module.exports = {
  defaultFunnel: "lloyd",
  shared: {
    brand: "Client onboarding",
    businessDays: 3,
    bookingWindowDays: 28,
    videoUrl: "/media/onboarding.mp4",
    videoPoster: "/media/onboarding-poster.jpg",
    placeholderSeconds: 20,
  },
  funnels: {
    lloyd: {
      repName: "Lloyd",
      repFull: "Lloyd Howarth",
      roam: { handle: "lloyd-howarth", slug: "" },
      lobbyShort: "https://ro.am/lloyd-howarth/",
      lobbyLong: "https://ro.am/lloyd-howarth/",
    },
    colin: {
      repName: "Colin",
      repFull: "Colin Davis",
      roam: { handle: "colin-davis", slug: "" },
      lobbyShort: "https://ro.am/colin-davis/",
      lobbyLong: "https://ro.am/colin-davis/",
    },
  },
};
