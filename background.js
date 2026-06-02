chrome.runtime.onInstalled.addListener(() => {
  updateBadge();
});

chrome.bookmarks.onCreated.addListener(() => {
  updateBadge();
});

chrome.bookmarks.onRemoved.addListener(() => {
  updateBadge();
});

chrome.bookmarks.onChanged.addListener(() => {
  updateBadge();
});

async function updateBadge() {
  try {
    const tree = await chrome.bookmarks.getTree();
    const count = countBookmarks(tree);
    chrome.action.setBadgeText({ text: count > 0 ? count.toString() : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#c8713a' });
  } catch (e) {
    console.error('更新徽章失败:', e);
  }
}

function countBookmarks(nodes) {
  let count = 0;
  for (const node of nodes) {
    if (node.url) {
      count++;
    }
    if (node.children) {
      count += countBookmarks(node.children);
    }
  }
  return count;
}