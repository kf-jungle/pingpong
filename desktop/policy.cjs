const home = "https://ping-pong.tech";
function trusted(url) {
  try {
    return new URL(url).origin === home && url.startsWith(home);
  } catch {
    return false;
  }
}
function microphone(permission, details) {
  return (
    permission === "media" &&
    details.isMainFrame &&
    trusted(details.requestingUrl) &&
    details.mediaTypes?.length === 1 &&
    details.mediaTypes[0] === "audio"
  );
}
function notifications(permission, details) {
  return permission === "notifications" && details.isMainFrame === true &&
    trusted(details.requestingUrl);
}
module.exports = { home, trusted, microphone, notifications };
