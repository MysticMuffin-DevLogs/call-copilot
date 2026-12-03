// Clicking the extension icon opens the side panel AND grants access to
// capture this tab's audio (Chrome requires the click to "invoke" the extension).
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: false })
  .catch((err) => console.error(err));

chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id }).catch((err) => console.error(err));
});
