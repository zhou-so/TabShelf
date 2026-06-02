class TabShelf {
  constructor() {
    this.currentView = 'tabs';
    this.tabsData = [];
    this.bookmarksData = [];
    this.domainAliases = {};
    this.searchQuery = '';
    this.draggedItem = null;
    
    this.init();
  }

  init() {
    this.bindEvents();
    this.loadDomainAliases();
    this.updateGreeting();
    this.updateDate();
    this.loadUserInfo();
    this.loadTabs();
  }

  bindEvents() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => this.switchView(e.target.dataset.view));
    });

    document.getElementById('searchInput').addEventListener('input', (e) => this.handleSearch(e.target.value));
    document.getElementById('clearBtn').addEventListener('click', () => this.clearSearch());
    document.getElementById('duplicateBtn').addEventListener('click', () => this.showDuplicatePanel());
    document.getElementById('panelClose').addEventListener('click', () => this.hideDuplicatePanel());
    document.getElementById('collapsePanel').addEventListener('click', () => this.hideDuplicatePanel());
    document.getElementById('cleanAllBtn').addEventListener('click', () => this.cleanAllDuplicates());
    document.getElementById('modalClose').addEventListener('click', () => this.hideModal());
    document.getElementById('modalCancel').addEventListener('click', () => this.hideModal());
    document.getElementById('modalConfirm').addEventListener('click', () => this.handleModalConfirm());

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.tooltip') && !e.target.closest('.item-title')) {
        this.hideTooltip();
      }
    });

    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      const card = e.target.closest('.card');
      if (card && this.draggedItem) {
        const folderId = card.dataset.folderId;
        if (folderId) {
          this.moveBookmarkToFolder(this.draggedItem, folderId);
        }
        card.classList.remove('drag-over');
      }
      this.draggedItem = null;
    });
  }

  async loadDomainAliases() {
    const result = await chrome.storage.local.get('bm_domain_aliases');
    this.domainAliases = result.bm_domain_aliases || {};
  }

  async saveDomainAlias(domain, alias) {
    this.domainAliases[domain] = alias;
    await chrome.storage.local.set({ bm_domain_aliases: this.domainAliases });
    this.showToast('已保存域名别名', 'success');
    this.render();
  }

  updateGreeting() {
    const hour = new Date().getHours();
    let greeting = '早上好';
    if (hour < 6) greeting = '凌晨好';
    else if (hour < 12) greeting = '早上好';
    else if (hour < 14) greeting = '中午好';
    else if (hour < 18) greeting = '下午好';
    else greeting = '晚上好';
    document.getElementById('greeting').textContent = greeting;
  }

  updateDate() {
    const options = { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
    const dateStr = new Date().toLocaleDateString('zh-CN', options);
    document.getElementById('date').textContent = dateStr;
  }

  async loadUserInfo() {
    try {
      const userInfo = await chrome.identity.getProfileUserInfo();
      if (userInfo.email) {
        const name = userInfo.email.split('@')[0];
        if (!/^\d+$/.test(name) && name.length <= 16) {
          document.getElementById('userInfo').textContent = name;
        }
      }
    } catch (e) {
      console.log('无法获取用户信息');
    }
  }

  async loadTabs() {
    try {
      this.tabsData = await chrome.tabs.query({});
      this.render();
    } catch (e) {
      console.error('加载标签页失败:', e);
    }
  }

  async loadBookmarks() {
    try {
      const tree = await chrome.bookmarks.getTree();
      this.bookmarksData = this.flattenBookmarks(tree[0].children || []);
      this.render();
    } catch (e) {
      console.error('加载书签失败:', e);
    }
  }

  flattenBookmarks(nodes, path = '', result = []) {
    for (const node of nodes) {
      if (node.children) {
        const newPath = path ? `${path} / ${node.title}` : node.title;
        result.push({
          id: node.id,
          title: node.title,
          url: null,
          children: node.children,
          path: newPath,
          isFolder: true
        });
        this.flattenBookmarks(node.children, newPath, result);
      } else {
        result.push({
          id: node.id,
          title: node.title,
          url: node.url,
          parentId: node.parentId,
          path: path,
          isFolder: false
        });
      }
    }
    return result;
  }

  switchView(view) {
    this.currentView = view;
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelector(`[data-view="${view}"]`).classList.add('active');
    
    document.getElementById('searchInput').placeholder = view === 'tabs' ? '搜索当前标签页' : '搜索书签';
    this.searchQuery = '';
    document.getElementById('searchInput').value = '';
    document.getElementById('clearBtn').style.display = 'none';
    
    if (view === 'tabs') {
      this.loadTabs();
    } else {
      this.loadBookmarks();
    }
    this.hideDuplicatePanel();
  }

  handleSearch(query) {
    this.searchQuery = query.toLowerCase().trim();
    document.getElementById('clearBtn').style.display = query ? 'block' : 'none';
    this.render();
  }

  clearSearch() {
    document.getElementById('searchInput').value = '';
    this.handleSearch('');
  }

  getDomain(url) {
    try {
      const parsed = new URL(url);
      const hostname = parsed.hostname;
      const port = parsed.port;
      
      const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
      if (ipRegex.test(hostname) && port) {
        return `${hostname}:${port}`;
      }
      return hostname;
    } catch {
      return url;
    }
  }

  groupByDomain(items) {
    const groups = {};
    for (const item of items) {
      const domain = this.getDomain(item.url);
      if (!groups[domain]) {
        groups[domain] = [];
      }
      groups[domain].push(item);
    }
    return groups;
  }

  groupBookmarksByFolder(items) {
    const folders = {};
    const bookmarks = {};
    
    for (const item of items) {
      if (item.isFolder) {
        folders[item.id] = { title: item.title, path: item.path };
      } else {
        if (!bookmarks[item.parentId]) {
          bookmarks[item.parentId] = [];
        }
        bookmarks[item.parentId].push(item);
      }
    }
    
    const result = [];
    for (const folderId in bookmarks) {
      const folderInfo = folders[folderId];
      if (folderInfo) {
        result.push({
          id: folderId,
          title: folderInfo.title,
          path: folderInfo.path,
          bookmarks: bookmarks[folderId]
        });
      }
    }
    
    return result;
  }

  render() {
    const grid = document.getElementById('cardsGrid');
    
    if (this.currentView === 'tabs') {
      this.renderTabsView(grid);
    } else {
      this.renderBookmarksView(grid);
    }
  }

  renderTabsView(grid) {
    let items = [...this.tabsData];
    
    if (this.searchQuery) {
      items = items.filter(tab => {
        const domain = this.getDomain(tab.url);
        const alias = this.domainAliases[domain] || '';
        return tab.title.toLowerCase().includes(this.searchQuery) ||
               tab.url.toLowerCase().includes(this.searchQuery) ||
               alias.toLowerCase().includes(this.searchQuery);
      });
    }
    
    if (items.length === 0) {
      grid.innerHTML = this.renderEmptyState();
      return;
    }
    
    const groups = this.groupByDomain(items);
    const sortedDomains = Object.keys(groups).sort();
    
    let html = '';
    for (const domain of sortedDomains) {
      const alias = this.domainAliases[domain];
      const tabs = groups[domain];
      
      html += `
        <div class="card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-title">${alias || domain}</div>
              ${alias ? `<div class="card-subtitle">${domain}</div>` : ''}
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="card-count">${tabs.length}</span>
              <div class="card-actions">
                <button class="card-action-btn edit-alias" data-domain="${domain}" title="编辑别名">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <div class="card-content">
      `;
      
      for (const tab of tabs) {
        const isCurrent = tab.active;
        const isPinned = tab.pinned;
        
        html += `
          <div class="item-row" data-tab-id="${tab.id}" data-window-id="${tab.windowId}" title="${tab.title}">
            <div class="item-favicon">
              ${tab.favIconUrl ? `<img src="${tab.favIconUrl}" alt="">` : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="15" x2="15" y2="15"/></svg>'}
            </div>
            <div class="item-info">
              <div class="item-title" data-full-title="${tab.title}">${tab.title}</div>
              <div class="item-tags">
                <span class="tag">窗口 ${tab.windowId}</span>
                ${isCurrent ? '<span class="tag current">当前</span>' : ''}
                ${isPinned ? '<span class="tag pinned">已固定</span>' : ''}
              </div>
            </div>
            <div class="item-actions">
              <button class="item-action-btn save-bookmark" data-tab-id="${tab.id}" title="保存为书签">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M19 21l-7-7 7-7M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>
                </svg>
              </button>
              <button class="item-action-btn close-tab" data-tab-id="${tab.id}" title="关闭标签页">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          </div>
        `;
      }
      
      html += '</div></div>';
    }
    
    grid.innerHTML = html;
    this.bindTabEvents();
  }

  renderBookmarksView(grid) {
    let items = [...this.bookmarksData];
    
    if (this.searchQuery) {
      items = items.filter(item => {
        if (item.isFolder) return item.title.toLowerCase().includes(this.searchQuery);
        return item.title.toLowerCase().includes(this.searchQuery) ||
               item.url.toLowerCase().includes(this.searchQuery);
      });
    }
    
    const folders = this.groupBookmarksByFolder(items);
    
    if (folders.length === 0) {
      grid.innerHTML = this.renderEmptyState();
      return;
    }
    
    let html = '';
    for (const folder of folders) {
      html += `
        <div class="card" data-folder-id="${folder.id}">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-title">${folder.title}</div>
              <div class="card-subtitle">${folder.path}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="card-count">${folder.bookmarks.length}</span>
              <div class="card-actions">
                <button class="card-action-btn rename-folder" data-folder-id="${folder.id}" data-folder-title="${folder.title}" title="重命名文件夹">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <div class="card-content">
      `;
      
      for (const bookmark of folder.bookmarks) {
        const domain = this.getDomain(bookmark.url);
        
        html += `
          <div class="item-row" draggable="true" data-bookmark-id="${bookmark.id}" title="${bookmark.title}">
            <div class="item-favicon">
              ${bookmark.url ? `<img src="https://www.google.com/s2/favicons?domain=${domain}" alt="">` : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="15" x2="15" y2="15"/></svg>'}
            </div>
            <div class="item-info">
              <div class="item-title" data-full-title="${bookmark.title}">${bookmark.title}</div>
              <div class="item-domain">${domain}</div>
            </div>
            <div class="item-actions">
              <button class="item-action-btn edit-bookmark" data-bookmark-id="${bookmark.id}" title="编辑书签">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </button>
              <button class="item-action-btn delete-bookmark" data-bookmark-id="${bookmark.id}" title="删除书签">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                </svg>
              </button>
            </div>
          </div>
        `;
      }
      
      html += '</div></div>';
    }
    
    grid.innerHTML = html;
    this.bindBookmarkEvents();
  }

  renderEmptyState() {
    return `
      <div class="empty-state">
        <svg class="empty-icon" viewBox="0 0 128 128" fill="none">
          <rect x="24" y="32" width="80" height="72" rx="4" stroke="#9a918a" stroke-width="2"/>
          <line x1="24" y1="48" x2="104" y2="48" stroke="#9a918a" stroke-width="2"/>
          <line x1="24" y1="64" x2="92" y2="64" stroke="#9a918a" stroke-width="2"/>
          <line x1="24" y1="80" x2="88" y2="80" stroke="#9a918a" stroke-width="2"/>
          <rect x="88" y="28" width="16" height="8" rx="2" fill="#c8713a"/>
        </svg>
        <h3>暂无结果</h3>
        <p>请尝试调整搜索关键词或切换视图。</p>
      </div>
    `;
  }

  bindTabEvents() {
    document.querySelectorAll('.item-row[data-tab-id]').forEach(row => {
      row.addEventListener('click', (e) => {
        if (!e.target.closest('.item-action-btn')) {
          const tabId = parseInt(row.dataset.tabId);
          const windowId = parseInt(row.dataset.windowId);
          this.switchToTab(tabId, windowId);
        }
      });
      
      row.querySelector('.item-title')?.addEventListener('mouseenter', (e) => {
        this.showTooltip(e.target.dataset.fullTitle, e);
      });
      
      row.querySelector('.item-title')?.addEventListener('mouseleave', () => {
        this.hideTooltip();
      });
    });
    
    document.querySelectorAll('.save-bookmark').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tabId = parseInt(btn.dataset.tabId);
        this.saveTabAsBookmark(tabId);
      });
    });
    
    document.querySelectorAll('.close-tab').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tabId = parseInt(btn.dataset.tabId);
        this.closeTab(tabId);
      });
    });
    
    document.querySelectorAll('.edit-alias').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const domain = btn.dataset.domain;
        this.showEditAliasModal(domain);
      });
    });
  }

  bindBookmarkEvents() {
    document.querySelectorAll('.item-row[data-bookmark-id]').forEach(row => {
      row.addEventListener('click', (e) => {
        if (!e.target.closest('.item-action-btn')) {
          const bookmarkId = row.dataset.bookmarkId;
          const bookmark = this.bookmarksData.find(b => b.id === bookmarkId);
          if (bookmark?.url) {
            chrome.tabs.create({ url: bookmark.url });
          }
        }
      });
      
      row.addEventListener('dragstart', (e) => {
        this.draggedItem = row.dataset.bookmarkId;
        row.classList.add('dragging');
      });
      
      row.addEventListener('dragend', (e) => {
        row.classList.remove('dragging');
        document.querySelectorAll('.card').forEach(card => card.classList.remove('drag-over'));
      });
      
      row.querySelector('.item-title')?.addEventListener('mouseenter', (e) => {
        this.showTooltip(e.target.dataset.fullTitle, e);
      });
      
      row.querySelector('.item-title')?.addEventListener('mouseleave', () => {
        this.hideTooltip();
      });
    });
    
    document.querySelectorAll('.card[data-folder-id]').forEach(card => {
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drag-over');
      });
      
      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
      });
    });
    
    document.querySelectorAll('.edit-bookmark').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bookmarkId = btn.dataset.bookmarkId;
        this.showEditBookmarkModal(bookmarkId);
      });
    });
    
    document.querySelectorAll('.delete-bookmark').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bookmarkId = btn.dataset.bookmarkId;
        this.deleteBookmark(bookmarkId);
      });
    });
    
    document.querySelectorAll('.rename-folder').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const folderId = btn.dataset.folderId;
        const folderTitle = btn.dataset.folderTitle;
        this.showRenameFolderModal(folderId, folderTitle);
      });
    });
  }

  showTooltip(text, e) {
    const tooltip = document.getElementById('tooltip');
    tooltip.textContent = text;
    tooltip.classList.add('visible');
    
    const rect = e.target.getBoundingClientRect();
    tooltip.style.left = `${rect.left}px`;
    tooltip.style.top = `${rect.bottom + 8}px`;
    
    if (tooltip.offsetLeft + tooltip.offsetWidth > window.innerWidth) {
      tooltip.style.left = `${window.innerWidth - tooltip.offsetWidth - 20}px`;
    }
  }

  hideTooltip() {
    document.getElementById('tooltip').classList.remove('visible');
  }

  async switchToTab(tabId, windowId) {
    try {
      await chrome.windows.update(windowId, { focused: true });
      await chrome.tabs.update(tabId, { active: true });
    } catch (e) {
      console.error('切换标签页失败:', e);
    }
  }

  async closeTab(tabId) {
    try {
      await chrome.tabs.remove(tabId);
      this.showToast('已关闭标签页', 'success');
      this.loadTabs();
    } catch (e) {
      this.showToast(`关闭标签页失败: ${e.message}`, 'error');
    }
  }

  async saveTabAsBookmark(tabId) {
    try {
      const tabs = await chrome.tabs.get(tabId);
      const tab = tabs;
      
      const existingBookmarks = await chrome.bookmarks.search({ url: tab.url });
      if (existingBookmarks.length > 0) {
        const confirmed = confirm('已存在相同链接的书签，是否继续添加？');
        if (!confirmed) return;
      }
      
      const folders = await chrome.bookmarks.getTree();
      let targetFolderId = '1';
      if (folders[0]?.children) {
        const bookmarksBar = folders[0].children.find(c => c.id === '1');
        if (bookmarksBar?.children?.length > 0) {
          targetFolderId = bookmarksBar.children[0]?.id || '1';
        }
      }
      
      await chrome.bookmarks.create({
        parentId: targetFolderId,
        title: tab.title,
        url: tab.url
      });
      
      const folderInfo = await chrome.bookmarks.get(targetFolderId);
      this.showToast(`已保存到书签文件夹：${folderInfo[0]?.title || '书签栏'}`, 'success');
    } catch (e) {
      this.showToast(`保存书签失败: ${e.message}`, 'error');
    }
  }

  async deleteBookmark(bookmarkId) {
    try {
      await chrome.bookmarks.remove(bookmarkId);
      this.showToast('已删除书签', 'success');
      this.loadBookmarks();
    } catch (e) {
      this.showToast(`删除书签失败: ${e.message}`, 'error');
    }
  }

  async moveBookmarkToFolder(bookmarkId, folderId) {
    try {
      await chrome.bookmarks.move(bookmarkId, { parentId: folderId });
      const folder = await chrome.bookmarks.get(folderId);
      this.showToast(`已移动到文件夹：${folder[0]?.title}`, 'success');
      this.loadBookmarks();
    } catch (e) {
      this.showToast(`移动书签失败: ${e.message}`, 'error');
    }
  }

  showModal(title, bodyContent, confirmHandler, data = {}) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyContent;
    document.getElementById('modalOverlay').classList.add('visible');
    
    const confirmBtn = document.getElementById('modalConfirm');
    confirmBtn.onclick = () => {
      if (confirmHandler) {
        confirmHandler(data);
      }
      this.hideModal();
    };
  }

  hideModal() {
    document.getElementById('modalOverlay').classList.remove('visible');
  }

  showEditAliasModal(domain) {
    const currentAlias = this.domainAliases[domain] || '';
    const body = `
      <div class="form-group">
        <label>域名</label>
        <input type="text" id="editDomain" class="form-input" value="${domain}" readonly>
      </div>
      <div class="form-group">
        <label>别名</label>
        <input type="text" id="editAlias" class="form-input" placeholder="输入别名" value="${currentAlias}">
      </div>
    `;
    
    this.showModal('编辑域名别名', body, () => {
      const alias = document.getElementById('editAlias').value.trim();
      this.saveDomainAlias(domain, alias);
    });
  }

  showEditBookmarkModal(bookmarkId) {
    const bookmark = this.bookmarksData.find(b => b.id === bookmarkId);
    if (!bookmark) return;
    
    const body = `
      <div class="form-group">
        <label>标题</label>
        <input type="text" id="editTitle" class="form-input" value="${bookmark.title}">
      </div>
      <div class="form-group">
        <label>链接地址</label>
        <input type="text" id="editUrl" class="form-input" value="${bookmark.url}">
      </div>
    `;
    
    this.showModal('编辑书签', body, async () => {
      const title = document.getElementById('editTitle').value.trim();
      const url = document.getElementById('editUrl').value.trim();
      
      await chrome.bookmarks.update(bookmarkId, { title, url });
      this.showToast('已更新书签', 'success');
      this.loadBookmarks();
    });
  }

  showRenameFolderModal(folderId, currentTitle) {
    const body = `
      <div class="form-group">
        <label>文件夹名称</label>
        <input type="text" id="editFolderName" class="form-input" value="${currentTitle}">
      </div>
    `;
    
    this.showModal('重命名文件夹', body, async () => {
      const title = document.getElementById('editFolderName').value.trim();
      
      await chrome.bookmarks.update(folderId, { title });
      this.showToast('已更新书签文件夹名称', 'success');
      this.loadBookmarks();
    });
  }

  handleModalConfirm() {
    this.hideModal();
  }

  showDuplicatePanel() {
    const panel = document.getElementById('duplicatePanel');
    panel.classList.add('visible');
    
    if (this.currentView === 'tabs') {
      this.detectTabDuplicates();
    } else {
      this.detectBookmarkDuplicates();
    }
  }

  hideDuplicatePanel() {
    document.getElementById('duplicatePanel').classList.remove('visible');
  }

  detectTabDuplicates() {
    const urlGroups = {};
    
    for (const tab of this.tabsData) {
      if (!urlGroups[tab.url]) {
        urlGroups[tab.url] = [];
      }
      urlGroups[tab.url].push(tab);
    }
    
    const duplicates = Object.values(urlGroups).filter(group => group.length > 1);
    this.renderDuplicatePanel(duplicates, 'tabs');
  }

  detectBookmarkDuplicates() {
    const bookmarks = this.bookmarksData.filter(b => !b.isFolder);
    const urlGroups = {};
    
    for (const bookmark of bookmarks) {
      if (!urlGroups[bookmark.url]) {
        urlGroups[bookmark.url] = [];
      }
      urlGroups[bookmark.url].push(bookmark);
    }
    
    const duplicates = Object.values(urlGroups).filter(group => group.length > 1);
    this.renderDuplicatePanel(duplicates, 'bookmarks');
  }

  renderDuplicatePanel(groups, type) {
    const content = document.getElementById('panelContent');
    const title = document.getElementById('panelTitle');
    
    if (groups.length === 0) {
      title.textContent = '重复项';
      content.innerHTML = `
        <div class="empty-state">
          <svg class="empty-icon" viewBox="0 0 128 128" fill="none">
            <path d="M64 24c-22.1 0-40 17.9-40 40s17.9 40 40 40 40-17.9 40-40-17.9-40-40-40z" stroke="#5a7a62" stroke-width="2"/>
            <path d="m48 64 12 12 24-24" stroke="#5a7a62" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <h3>暂无重复项</h3>
          <p>当前视图没有发现重复内容。</p>
        </div>
      `;
      return;
    }
    
    title.textContent = `发现 ${groups.length} 组重复${type === 'tabs' ? '标签页' : '书签'}`;
    
    let html = '';
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      const url = group[0].url;
      const selectedId = this.selectBestItem(group, type);
      
      html += `
        <div class="duplicate-group" data-group-index="${i}">
          <div class="duplicate-group-header">
            <div class="duplicate-url" title="${url}">${url}</div>
            <div class="duplicate-count">${group.length} 个重复</div>
          </div>
          <div class="duplicate-items">
      `;
      
      for (const item of group) {
        const isSelected = (type === 'tabs' ? item.id : item.id) === selectedId;
        const meta = type === 'tabs' 
          ? `窗口 ${item.windowId}${item.active ? ' · 当前' : ''}${item.pinned ? ' · 已固定' : ''}`
          : item.path;
        
        html += `
          <div class="duplicate-item ${isSelected ? 'selected' : ''}">
            <input type="radio" name="group-${i}" value="${item.id}" ${isSelected ? 'checked' : ''}>
            <div class="duplicate-item-info">
              <div class="duplicate-item-title" title="${item.title}">${item.title}</div>
              <div class="duplicate-item-meta">${meta}</div>
            </div>
          </div>
        `;
      }
      
      html += `
            </div>
            <div class="duplicate-group-footer">
              <button class="clean-group-btn" data-group-index="${i}">清理（保留 1 个）</button>
            </div>
          </div>
        `;
    }
    
    content.innerHTML = html;
    
    document.querySelectorAll('.clean-group-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const groupIndex = parseInt(e.target.dataset.groupIndex);
        this.cleanDuplicateGroup(groups[groupIndex], type);
      });
    });
  }

  selectBestItem(items, type) {
    let selected = items[0];
    
    for (const item of items) {
      if (type === 'tabs') {
        if (item.active) return item.id;
        if (item.pinned && !selected.pinned) selected = item;
      }
    }
    
    return type === 'tabs' ? selected.id : selected.id;
  }

  async cleanDuplicateGroup(group, type) {
    const panelContent = document.getElementById('panelContent');
    const selectedId = panelContent.querySelector(`input[name="group-${group[0]?.url?.hashCode()}"]:checked`)?.value;
    
    const toRemove = group.filter(item => (type === 'tabs' ? item.id : item.id) !== selectedId);
    
    for (const item of toRemove) {
      try {
        if (type === 'tabs') {
          await chrome.tabs.remove(item.id);
        } else {
          await chrome.bookmarks.remove(item.id);
        }
      } catch (e) {
        console.error('清理失败:', e);
      }
    }
    
    this.showToast(`已清理 ${toRemove.length} 个重复项`, 'success');
    
    if (type === 'tabs') {
      this.loadTabs();
    } else {
      this.loadBookmarks();
    }
    
    if (this.currentView === 'tabs') {
      this.detectTabDuplicates();
    } else {
      this.detectBookmarkDuplicates();
    }
  }

  async cleanAllDuplicates() {
    const panelContent = document.getElementById('panelContent');
    const groups = panelContent.querySelectorAll('.duplicate-group');
    
    for (const group of groups) {
      const groupIndex = parseInt(group.dataset.groupIndex);
      const selectedId = panelContent.querySelector(`input[name="group-${groupIndex}"]:checked`)?.value;
      const duplicateItems = group.querySelectorAll('.duplicate-item');
      const items = [];
      
      duplicateItems.forEach(item => {
        const id = item.querySelector('input').value;
        const title = item.querySelector('.duplicate-item-title').textContent;
        const url = group.querySelector('.duplicate-url').textContent;
        items.push({ id, title, url });
      });
      
      const toRemove = items.filter(item => item.id !== selectedId);
      
      for (const item of toRemove) {
        try {
          if (this.currentView === 'tabs') {
            await chrome.tabs.remove(parseInt(item.id));
          } else {
            await chrome.bookmarks.remove(item.id);
          }
        } catch (e) {
          console.error('清理失败:', e);
        }
      }
    }
    
    this.showToast('已完成全部清理', 'success');
    
    if (this.currentView === 'tabs') {
      this.loadTabs();
    } else {
      this.loadBookmarks();
    }
    
    this.hideDuplicatePanel();
  }

  showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    container.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'fadeOut 0.3s ease';
      setTimeout(() => {
        toast.remove();
      }, 300);
    }, 3000);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new TabShelf();
});