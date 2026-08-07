const ICONS = {
	up: '<svg class="icon" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4l9 12H3z"/></svg>',
	down: '<svg class="icon" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 20L3 8h18z"/></svg>',
	comment:
		'<svg class="icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
	download:
		'<svg class="icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
	trash: '<svg class="icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
	check: '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="8 12 11 15 16 9"/></svg>',
	errorX:
		'<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
	inbox: '<svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
}

class RedditSavePopup {
	constructor() {
		this.currentPostData = null
		this.savedPosts = {}
		this.init()
	}

	escapeHtml(text) {
		const div = document.createElement("div")
		div.textContent = text ?? ""
		return div.innerHTML
	}

	voteHtml(score) {
		const isUp = score >= 0
		return `<span class="vote-count ${isUp ? "up" : "down"}">${
			isUp ? ICONS.up : ICONS.down
		} ${Math.abs(score)}</span>`
	}

	thumbUrl(post) {
		return (post.media || []).find((m) => m.type === "image")?.url || post.imageUrl || ""
	}

	async init() {
		this.setupTabs()
		this.setupEventListeners()
		this.setupSearchAndSort()
		this.setupExportAll()
		this.setupImport()
		await this.checkCurrentTab()
		await this.loadSavedPosts()
	}

	setupTabs() {
		const tabs = document.querySelectorAll(".tab")
		const tabContents = document.querySelectorAll(".tab-content")

		tabs.forEach((tab) => {
			tab.addEventListener("click", () => {
				tabs.forEach((t) => t.classList.remove("active"))
				tabContents.forEach((tc) => tc.classList.remove("active"))

				tab.classList.add("active")
				const targetTab = tab.dataset.tab
				document.getElementById(`${targetTab}-tab`).classList.add("active")

				if (targetTab === "saved") {
					this.loadSavedPosts()
				}
			})
		})
	}

	setupEventListeners() {
		document.getElementById("save-btn").addEventListener("click", () => {
			this.saveCurrentPost()
		})
	}

	async checkCurrentTab() {
		try {
			const [tab] = await chrome.tabs.query({
				active: true,
				currentWindow: true,
			})

			if (this.isRedditPost(tab.url)) {
				chrome.tabs.sendMessage(
					tab.id,
					{ action: "getPostData" },
					(response) => {
						if (chrome.runtime.lastError) {
							// Content script not injected yet (e.g. page loaded before install/reload)
							this.showNotRedditPost()
							return
						}
						if (response && response.success) {
							this.displayCurrentPost(response.data)
						} else {
							this.showNotRedditPost()
						}
					}
				)
			} else {
				this.showNotRedditPost()
			}
		} catch (error) {
			console.error("Error checking current tab:", error)
			this.showNotRedditPost()
		}
	}

	isRedditPost(url) {
		return url && url.includes("reddit.com/r/") && url.includes("/comments/")
	}

	displayCurrentPost(postData) {
		this.currentPostData = postData

		document.getElementById("post-title").textContent = postData.title
		document.getElementById("post-meta").innerHTML = `
            ${this.voteHtml(postData.score)}
            <span class="meta-item">${ICONS.comment} ${postData.commentCount}</span>
            <span class="subreddit-pill">${this.escapeHtml(postData.subreddit)}</span>
        `

		document.getElementById("current-post").style.display = "block"
		document.getElementById("save-btn").disabled = false
		document.getElementById("btn-text").textContent = "Save This Post"
	}

	showNotRedditPost() {
		document.getElementById("current-post").style.display = "none"
		document.getElementById("save-btn").disabled = true
		document.getElementById("btn-text").textContent = "Not a Reddit Post"
	}

	async saveCurrentPost() {
		if (!this.currentPostData) return

		try {
			this.showStatus("Saving post...", "loading")
			document.getElementById("save-btn").disabled = true

			const [tab] = await chrome.tabs.query({
				active: true,
				currentWindow: true,
			})

			chrome.tabs.sendMessage(
				tab.id,
				{ action: "getCommentsData" },
				async (response) => {
					if (chrome.runtime.lastError) {
						this.showStatus("Reload the Reddit tab and try again", "error")
						document.getElementById("save-btn").disabled = false
						return
					}
					if (response && response.success) {
						const apiPostData = response.additionalPostData || {}

						const saveData = {
							id: this.currentPostData.id,
							title: this.currentPostData.title,
							subreddit: this.currentPostData.subreddit,
							author: this.currentPostData.author,
							score: this.currentPostData.score,
							url: this.currentPostData.url,
							selftext:
								apiPostData.selftext || this.currentPostData.selftext || "",
							imageUrl:
								apiPostData.imageUrl || this.currentPostData.imageUrl || "",
							media: apiPostData.media?.length
								? apiPostData.media
								: this.currentPostData.media || [],
							savedAt: new Date().toISOString(),
							commentCount: response.data.length,
							comments: response.data,
						}

						await this.saveToStorage(saveData)
						this.showStatus("Post saved successfully!", "success")

						setTimeout(() => {
							document.getElementById("save-btn").disabled = false
							document.getElementById("btn-text").textContent = "Save This Post"
							this.clearStatus()
						}, 2000)
					} else {
						this.showStatus("Failed to fetch comments", "error")
						document.getElementById("save-btn").disabled = false
					}
				}
			)
		} catch (error) {
			console.error("Error saving post:", error)
			this.showStatus("Error saving post", "error")
			document.getElementById("save-btn").disabled = false
		}
	}

	async saveToStorage(postData) {
		try {
			const result = await chrome.storage.local.get("savedPosts")
			const savedPosts = result.savedPosts || {}

			savedPosts[postData.id] = postData

			await chrome.storage.local.set({ savedPosts })
		} catch (error) {
			console.error("Error saving to storage:", error)
			throw error
		}
	}

	async loadSavedPosts() {
		try {
			const result = await chrome.storage.local.get("savedPosts")
			this.savedPosts = result.savedPosts || {}
			this.renderSavedPosts()
		} catch (error) {
			console.error("Error loading saved posts:", error)
		}
	}

	getFilteredSortedPosts() {
		const query = (document.getElementById("search-input")?.value || "")
			.trim()
			.toLowerCase()
		const sortBy = document.getElementById("sort-select")?.value || "newest"

		let posts = Object.values(this.savedPosts)

		if (query) {
			posts = posts.filter((post) =>
				[post.title, post.subreddit, post.author]
					.filter(Boolean)
					.some((field) => field.toLowerCase().includes(query))
			)
		}

		const sorters = {
			newest: (a, b) => new Date(b.savedAt) - new Date(a.savedAt),
			oldest: (a, b) => new Date(a.savedAt) - new Date(b.savedAt),
			score: (a, b) => b.score - a.score,
			comments: (a, b) => (b.commentCount || 0) - (a.commentCount || 0),
		}

		return posts.sort(sorters[sortBy] || sorters.newest)
	}

	renderSavedPosts() {
		const container = document.getElementById("saved-posts-container")

		if (Object.keys(this.savedPosts).length === 0) {
			container.innerHTML = `
                    <div class="empty-state">
                        ${ICONS.inbox}
                        <p>No saved posts yet</p>
                        <p class="hint">Go to a Reddit post and click save!</p>
                    </div>
                `
			return
		}

		const postsArray = this.getFilteredSortedPosts()

		if (postsArray.length === 0) {
			container.innerHTML = `
                    <div class="empty-search">
                        No saved posts match your search.
                    </div>
                `
			return
		}

		container.innerHTML = postsArray
			.map((post) => {
				const thumb = this.thumbUrl(post)
				return `
                <div class="saved-post" data-post-id="${post.id}">
                    <div class="saved-post-title">${this.escapeHtml(post.title)}</div>
                    <div class="saved-post-meta-row">
                        <div>
                            ${
															thumb
																? `<img class="thumb" src="${this.escapeHtml(
																		thumb
																	)}" loading="lazy" />`
																: ""
														}
                            <span class="subreddit-pill">${this.escapeHtml(
															post.subreddit
														)}</span>
                            ${this.voteHtml(post.score)}
                            <span class="meta-item">${ICONS.comment} ${
													post.commentCount
												}</span>
                        </div>
                        <div class="post-actions">
                            <span>${this.getTimeAgo(post.savedAt)}</span>
                            <div class="dropdown post-export-dropdown">
                                <button class="menu-btn export-menu-btn" data-post-id="${
																	post.id
																}" title="Export">${ICONS.download}</button>
                                <div class="dropdown-menu">
                                    <button class="dropdown-item" data-post-id="${
																			post.id
																		}" data-format="json">JSON</button>
                                    <button class="dropdown-item" data-post-id="${
																			post.id
																		}" data-format="md">Markdown</button>
                                    <button class="dropdown-item" data-post-id="${
																			post.id
																		}" data-format="pdf">PDF</button>
                                    <button class="dropdown-item" data-post-id="${
																			post.id
																		}" data-format="toon">TOON</button>
                                </div>
                            </div>
                            <button class="delete-btn" data-post-id="${
															post.id
														}" title="Delete">${ICONS.trash}</button>
                        </div>
                    </div>
                </div>
            `
			})
			.join("")

		container.querySelectorAll(".thumb").forEach((img) => {
			img.addEventListener("error", () => img.remove())
		})

		container.querySelectorAll(".saved-post").forEach((postEl) => {
			postEl.addEventListener("click", (e) => {
				if (
					!e.target.closest(".delete-btn") &&
					!e.target.closest(".menu-btn") &&
					!e.target.closest(".dropdown-item")
				) {
					const postId = postEl.dataset.postId
					this.viewSavedPost(postId)
				}
			})
		})

		container.querySelectorAll(".delete-btn").forEach((deleteBtn) => {
			deleteBtn.addEventListener("click", (e) => {
				e.stopPropagation()
				const postId = deleteBtn.dataset.postId
				this.deleteSavedPost(postId)
			})
		})

		container.querySelectorAll(".export-menu-btn").forEach((menuBtn) => {
			menuBtn.addEventListener("click", (e) => {
				e.stopPropagation()
				const menu = menuBtn.nextElementSibling
				const isOpen = menu.classList.contains("open")
				this.closeAllDropdowns()
				if (!isOpen) menu.classList.add("open")
			})
		})

		container.querySelectorAll(".post-export-dropdown .dropdown-item").forEach((item) => {
			item.addEventListener("click", (e) => {
				e.stopPropagation()
				const { postId, format } = item.dataset
				this.exportSinglePost(postId, format)
				this.closeAllDropdowns()
			})
		})
	}

	closeAllDropdowns() {
		document
			.querySelectorAll(".dropdown-menu.open")
			.forEach((menu) => menu.classList.remove("open"))
	}

	async exportSinglePost(postId, format) {
		const post = this.savedPosts[postId]
		if (!post) return

		this.showSavedStatus(`Generating ${format.toUpperCase()}...`, "loading")
		try {
			await RedditExport.exportPost(post, format)
			this.showSavedStatus(`Exported as ${format.toUpperCase()}`, "success")
		} catch (error) {
			console.error("Export failed:", error)
			this.showSavedStatus(`Export failed: ${error.message}`, "error")
		}
	}

	setupSearchAndSort() {
		document
			.getElementById("search-input")
			.addEventListener("input", () => this.renderSavedPosts())
		document
			.getElementById("sort-select")
			.addEventListener("change", () => this.renderSavedPosts())

		document.addEventListener("click", () => this.closeAllDropdowns())
	}

	setupExportAll() {
		const btn = document.getElementById("export-all-btn")
		const menu = document.getElementById("export-all-menu")

		btn.addEventListener("click", (e) => {
			e.stopPropagation()
			const isOpen = menu.classList.contains("open")
			this.closeAllDropdowns()
			if (!isOpen) menu.classList.add("open")
		})

		menu.querySelectorAll(".dropdown-item").forEach((item) => {
			item.addEventListener("click", async (e) => {
				e.stopPropagation()
				const format = item.dataset.format
				const posts = this.getFilteredSortedPosts()
				this.closeAllDropdowns()

				if (posts.length === 0) {
					this.showSavedStatus("No saved posts to export", "error")
					return
				}

				this.showSavedStatus(`Generating ${format.toUpperCase()}...`, "loading")
				try {
					await RedditExport.exportPosts(posts, format)
					this.showSavedStatus(
						`Exported ${posts.length} post(s) as ${format.toUpperCase()}`,
						"success"
					)
				} catch (error) {
					console.error("Bulk export failed:", error)
					this.showSavedStatus(`Export failed: ${error.message}`, "error")
				}
			})
		})
	}

	setupImport() {
		const importBtn = document.getElementById("import-btn")
		const importInput = document.getElementById("import-input")

		importBtn.addEventListener("click", () => importInput.click())

		importInput.addEventListener("change", async () => {
			const file = importInput.files[0]
			importInput.value = ""
			if (!file) return

			try {
				const text = await file.text()
				const parsed = JSON.parse(text)
				const importedPosts = this.normalizeImportedData(parsed)

				if (importedPosts.length === 0) {
					throw new Error("No valid posts found in file")
				}

				const result = await chrome.storage.local.get("savedPosts")
				const savedPosts = result.savedPosts || {}

				let added = 0
				let updated = 0
				for (const post of importedPosts) {
					if (!post.id) continue
					if (savedPosts[post.id]) updated++
					else added++
					savedPosts[post.id] = post
				}

				await chrome.storage.local.set({ savedPosts })
				await this.loadSavedPosts()

				this.showSavedStatus(`Imported: ${added} added, ${updated} updated`, "success")
			} catch (error) {
				console.error("Import failed:", error)
				this.showSavedStatus(`Import failed: ${error.message}`, "error")
			}
		})
	}

	normalizeImportedData(parsed) {
		if (Array.isArray(parsed)) return parsed.filter((p) => p && p.id)

		if (parsed && typeof parsed === "object") {
			if (parsed.id) return [parsed]

			const values = Object.values(parsed)
			if (values.every((v) => v && typeof v === "object" && v.id)) {
				return values
			}
		}

		return []
	}

	statusIcon(type) {
		if (type === "success") return ICONS.check
		if (type === "error") return ICONS.errorX
		return '<div class="spinner" style="width:14px;height:14px;margin:0;"></div>'
	}

	showSavedStatus(message, type) {
		const statusEl = document.getElementById("saved-status")
		statusEl.innerHTML = `${this.statusIcon(type)} ${this.escapeHtml(message)}`
		statusEl.className = `status-message status-${type}`
		statusEl.style.display = "flex"

		setTimeout(() => {
			statusEl.style.display = "none"
		}, 3000)
	}

	async deleteSavedPost(postId) {
		try {
			const result = await chrome.storage.local.get("savedPosts")
			const savedPosts = result.savedPosts || {}

			delete savedPosts[postId]

			await chrome.storage.local.set({ savedPosts })
			await this.loadSavedPosts()
		} catch (error) {
			console.error("Error deleting post:", error)
		}
	}

	viewSavedPost(postId) {
		chrome.tabs.create({
			url: chrome.runtime.getURL(`viewer.html?postId=${postId}`),
		})
	}

	getTimeAgo(timestamp) {
		const now = new Date()
		const saved = new Date(timestamp)
		const diffMs = now - saved
		const diffMins = Math.floor(diffMs / 60000)
		const diffHours = Math.floor(diffMs / 3600000)
		const diffDays = Math.floor(diffMs / 86400000)

		if (diffMins < 60) return `${diffMins}m ago`
		if (diffHours < 24) return `${diffHours}h ago`
		return `${diffDays}d ago`
	}

	showStatus(message, type) {
		const statusEl = document.getElementById("status-message")
		statusEl.innerHTML = `${this.statusIcon(type)} ${this.escapeHtml(message)}`
		statusEl.className = `status-message status-${type}`
		statusEl.style.display = "flex"
	}

	clearStatus() {
		const statusEl = document.getElementById("status-message")
		statusEl.style.display = "none"
		statusEl.innerHTML = ""
		statusEl.className = "status-message"
	}
}

document.addEventListener("DOMContentLoaded", () => {
	new RedditSavePopup()
})
