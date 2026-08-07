const VIEWER_ICONS = {
	up: '<svg class="icon" width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4l9 12H3z"/></svg>',
	down: '<svg class="icon" width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M12 20L3 8h18z"/></svg>',
	comment:
		'<svg class="icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
	user: '<svg class="icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
	clock: '<svg class="icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
	link: '<svg class="icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
	film: '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>',
	check: '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="8 12 11 15 16 9"/></svg>',
	errorX:
		'<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
}

class PostViewer {
	constructor() {
		this.post = null
		this.init()
	}

	async init() {
		const urlParams = new URLSearchParams(window.location.search)
		const postId = urlParams.get("postId")

		if (!postId) {
			this.showError("No post ID provided")
			return
		}

		this.setupExportToolbar()
		await this.loadPost(postId)
	}

	setupExportToolbar() {
		document.querySelectorAll(".export-btn").forEach((btn) => {
			btn.addEventListener("click", () => this.exportPost(btn.dataset.format))
		})
	}

	async exportPost(format) {
		if (!this.post) return

		const statusEl = document.getElementById("export-status")
		statusEl.innerHTML = `<div class="spinner" style="width:14px;height:14px;margin:0;"></div> Generating ${format.toUpperCase()}...`
		statusEl.className = "export-status"

		try {
			await RedditExport.exportPost(this.post, format)
			statusEl.innerHTML = `${VIEWER_ICONS.check} Exported as ${format.toUpperCase()}`
			statusEl.className = "export-status success"
		} catch (error) {
			console.error("Export failed:", error)
			statusEl.innerHTML = `${VIEWER_ICONS.errorX} Export failed: ${this.escapeHtml(
				error.message
			)}`
			statusEl.className = "export-status error"
		}

		setTimeout(() => {
			statusEl.textContent = ""
			statusEl.className = "export-status"
		}, 3000)
	}

	async loadPost(postId) {
		try {
			const result = await chrome.storage.local.get("savedPosts")
			const savedPosts = result.savedPosts || {}
			const post = savedPosts[postId]

			if (!post) {
				this.showError("Post not found")
				return
			}

			this.post = post
			document.getElementById("export-toolbar").style.display = "flex"
			this.displayPost(post)
		} catch (error) {
			console.error("Error loading post:", error)
			this.showError("Error loading post")
		}
	}

	voteHtml(score, unitLabel) {
		const isUp = score >= 0
		return `<span class="vote-count ${isUp ? "up" : "down"}">${
			isUp ? VIEWER_ICONS.up : VIEWER_ICONS.down
		} ${Math.abs(score)}${unitLabel ? ` ${unitLabel}` : ""}</span>`
	}

	displayPost(post) {
		const contentDiv = document.getElementById("content")

		const postHtml = `
            <div class="post-container">
                <div class="post-header">
                    <h2 class="post-title">${this.escapeHtml(post.title)}</h2>
                    <div class="post-meta">
                        ${this.voteHtml(post.score)}
                        <span class="subreddit-pill">${this.escapeHtml(post.subreddit)}</span>
                        <span class="meta-item">${VIEWER_ICONS.user} u/${this.escapeHtml(
			post.author
		)}</span>
                        <span class="meta-item">${VIEWER_ICONS.comment} ${
			post.commentCount
		} comments</span>
                        <span class="meta-item">${VIEWER_ICONS.clock} ${this.getTimeAgo(
			post.savedAt
		)}</span>
                    </div>
                </div>
                ${this.renderPostContent(post)}
            </div>
        `

		const commentsHtml = `
            <div class="comments-section">
                <div class="comments-header">
                    <h3 class="comments-title">Comments (${post.comments?.length || 0})</h3>
                </div>
                ${(post.comments || [])
									.map((comment) => this.formatComment(comment))
									.join("")}
            </div>
        `

		contentDiv.innerHTML = postHtml + commentsHtml

		contentDiv.querySelectorAll(".media-item img, .media-item video").forEach((el) => {
			el.addEventListener("error", () => el.closest(".media-item")?.remove())
		})
	}

	collectMedia(post) {
		if (post.media?.length) return post.media
		if (post.imageUrl) return [{ type: "image", url: post.imageUrl }]
		return []
	}

	renderMedia(post) {
		const media = this.collectMedia(post)
		if (media.length === 0) return ""

		const items = media
			.map((m) => {
				const url = this.escapeHtml(m.url)

				if (m.type === "image" || m.type === "gif") {
					return `<div class="media-item"><img src="${url}" alt="Post media" loading="lazy" /></div>`
				}

				if (m.type === "gif-video") {
					return `<div class="media-item"><video src="${url}" autoplay muted loop playsinline controls></video></div>`
				}

				if (m.type === "video") {
					if (m.source === "reddit") {
						return `
                            <div class="media-item">
                                <video src="${url}" controls playsinline></video>
                                <div class="media-caption">Reddit-hosted video (no audio track available)</div>
                            </div>
                        `
					}
					return `
                        <div class="media-item">
                            <a class="media-link-card" href="${url}" target="_blank" rel="noopener noreferrer">
                                ${VIEWER_ICONS.film} Watch external video
                            </a>
                        </div>
                    `
				}

				return ""
			})
			.join("")

		return `<div class="post-media">${items}</div>`
	}

	renderPostContent(post) {
		let contentHtml = this.renderMedia(post)

		if (post.selftext && post.selftext.trim()) {
			contentHtml += `
                <div class="post-content">
                    ${this.formatPostText(post.selftext)}
                </div>
            `
		}

		const hasMedia = this.collectMedia(post).length > 0
		if (post.url && !post.url.includes("reddit.com") && !hasMedia) {
			contentHtml += `
                <div class="post-link">
                    <a href="${this.escapeHtml(
											post.url
										)}" target="_blank" rel="noopener noreferrer">
                        ${VIEWER_ICONS.link} ${this.escapeHtml(post.url)}
                    </a>
                </div>
            `
		}

		return contentHtml
	}

	formatInlineMarkdown(escapedText) {
		let html = escapedText
		html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
		html = html.replace(/\*(.+?)\*/g, "<em>$1</em>")
		html = html.replace(
			/\[([^\]]+)\]\(([^)]+)\)/g,
			'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
		)
		return html
	}

	formatPostText(text) {
		if (!text) return ""

		return text
			.split("\n\n")
			.map((paragraph) => paragraph.trim())
			.filter((paragraph) => paragraph.length > 0)
			.map((paragraph) => {
				const html = this.formatInlineMarkdown(this.escapeHtml(paragraph))
				return `<p>${html.replace(/\n/g, "<br>")}</p>`
			})
			.join("")
	}

	formatComment(comment) {
		const depth = Math.min(comment.depth || 0, 8)

		return `
            <div class="comment" data-depth="${depth}" style="${
			depth > 0 ? `margin-left:${depth * 18}px;` : ""
		}">
                <div class="comment-header">
                    <span class="comment-author">u/${this.escapeHtml(comment.author)}</span>
                    ${this.voteHtml(comment.score)}
                    <span class="comment-time">${this.escapeHtml(comment.timeAgo || "")}</span>
                </div>
                <div class="comment-body">
                    ${this.formatText(comment.body)}
                </div>
            </div>
        `
	}

	formatText(text) {
		if (!text) return ""

		return text
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line.length > 0)
			.map((line) => `<p>${this.formatInlineMarkdown(this.escapeHtml(line))}</p>`)
			.join("")
	}

	escapeHtml(text) {
		const div = document.createElement("div")
		div.textContent = text ?? ""
		return div.innerHTML
	}

	getTimeAgo(timestamp) {
		const now = new Date()
		const saved = new Date(timestamp)
		const diffMs = now - saved
		const diffMins = Math.floor(diffMs / 60000)
		const diffHours = Math.floor(diffMs / 3600000)
		const diffDays = Math.floor(diffMs / 86400000)

		if (diffMins < 60) return `Saved ${diffMins}m ago`
		if (diffHours < 24) return `Saved ${diffHours}h ago`
		return `Saved ${diffDays}d ago`
	}

	showError(message) {
		document.getElementById("content").innerHTML = `
            <div class="error">
                <h2>${VIEWER_ICONS.errorX} Error</h2>
                <p>${this.escapeHtml(message)}</p>
            </div>
        `
	}
}

document.addEventListener("DOMContentLoaded", () => {
	new PostViewer()
})
