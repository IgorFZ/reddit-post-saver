/**
 * Shared export module: JSON / Markdown / TOON / PDF encoders for saved Reddit posts.
 * Loaded as a plain script in popup.html and viewer.html (no bundler, no module system).
 *
 * Note: jsPDF's standard fonts only support WinAnsi glyphs — feeding them emoji corrupts
 * the glyph width table and garbles the rest of the line (not just the emoji itself).
 * So the PDF path below never emits emoji; it draws vote arrows/badges as vector shapes.
 */
const RedditExport = (() => {
	// ---------- filenames & downloads ----------

	function sanitizeFilename(name) {
		return (name || "reddit-post")
			.replace(/[\\/:*?"<>|]+/g, "")
			.replace(/\s+/g, "_")
			.slice(0, 80)
	}

	function timestampSlug(date = new Date()) {
		return date.toISOString().slice(0, 19).replace(/[:T]/g, "-")
	}

	function textToDataUrl(text, mimeType) {
		return `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`
	}

	function downloadDataUrl(dataUrl, filename) {
		if (typeof chrome !== "undefined" && chrome.downloads?.download) {
			chrome.downloads.download({ url: dataUrl, filename, saveAs: false })
			return
		}
		const a = document.createElement("a")
		a.href = dataUrl
		a.download = filename
		document.body.appendChild(a)
		a.click()
		a.remove()
	}

	function downloadBlob(blob, filename) {
		if (typeof chrome !== "undefined" && chrome.downloads?.download) {
			const url = URL.createObjectURL(blob)
			chrome.downloads.download({ url, filename, saveAs: false }, () => {
				setTimeout(() => URL.revokeObjectURL(url), 30000)
			})
			return
		}
		const url = URL.createObjectURL(blob)
		const a = document.createElement("a")
		a.href = url
		a.download = filename
		document.body.appendChild(a)
		a.click()
		a.remove()
		setTimeout(() => URL.revokeObjectURL(url), 30000)
	}

	function downloadText(content, filename, mimeType) {
		downloadDataUrl(textToDataUrl(content, mimeType), filename)
	}

	// ---------- media fetching (for ZIP bundling & PDF embedding) ----------

	// Domains covered by this extension's host_permissions — cross-origin fetch works
	// from extension pages without hitting CORS, since Chrome grants that for permitted hosts.
	const FETCHABLE_MEDIA_HOST_RE = /(^|\.)(redd\.it|redditmedia\.com|imgur\.com)$/i

	function isFetchableMediaUrl(url) {
		try {
			const { hostname, protocol } = new URL(url)
			return /^https?:$/.test(protocol) && FETCHABLE_MEDIA_HOST_RE.test(hostname)
		} catch {
			return false
		}
	}

	async function fetchAsBlob(url) {
		try {
			const res = await fetch(url)
			if (!res.ok) return null
			return await res.blob()
		} catch (error) {
			console.warn("RedditExport: failed to fetch media", url, error)
			return null
		}
	}

	const EXT_BY_MIME = {
		"image/jpeg": "jpg",
		"image/png": "png",
		"image/gif": "gif",
		"image/webp": "webp",
		"video/mp4": "mp4",
	}

	function extensionFor(blob, fallbackUrl) {
		if (blob.type && EXT_BY_MIME[blob.type]) return EXT_BY_MIME[blob.type]
		const match = fallbackUrl.match(/\.([a-z0-9]{2,4})(?:\?|$)/i)
		return match ? match[1].toLowerCase() : "bin"
	}

	function collectMediaEntries(post) {
		if (post.media?.length) return post.media
		if (post.imageUrl) return [{ type: "image", url: post.imageUrl }]
		return []
	}

	/** Downloads (and dedupes) every fetchable media URL across posts. Map<url, {localPath, blob}> */
	async function resolveMediaForExport(posts) {
		const urlToInfo = new Map()
		let index = 1

		for (const post of posts) {
			for (const media of collectMediaEntries(post)) {
				if (!isFetchableMediaUrl(media.url) || urlToInfo.has(media.url)) continue

				const blob = await fetchAsBlob(media.url)
				if (!blob) continue

				const ext = extensionFor(blob, media.url)
				const localPath = `media/${String(index).padStart(3, "0")}-${media.type}.${ext}`
				urlToInfo.set(media.url, { localPath, blob })
				index++
			}
		}

		return urlToInfo
	}

	function withMediaManifest(dataObj, mediaMap) {
		if (!mediaMap || mediaMap.size === 0) return dataObj
		const mediaManifest = Array.from(mediaMap.entries()).map(([url, info]) => ({
			url,
			localPath: info.localPath,
		}))
		return { ...dataObj, mediaManifest }
	}

	async function zipTextWithMedia(textFilename, textContent, mediaMap) {
		const zip = new window.JSZip()
		zip.file(textFilename, textContent)
		for (const info of mediaMap.values()) {
			zip.file(info.localPath, info.blob)
		}
		return zip.generateAsync({ type: "blob" })
	}

	// ---------- JSON ----------

	function toJSON(data) {
		return JSON.stringify(data, null, 2)
	}

	// ---------- Markdown ----------

	function formatScoreMd(score) {
		return `${score < 0 ? "▼" : "▲"} ${score}`
	}

	function renderMediaMarkdown(post, mediaMap) {
		const media = collectMediaEntries(post)
		if (media.length === 0) return []

		const lines = []
		media.forEach((m, i) => {
			const localPath = mediaMap?.get(m.url)?.localPath
			const displayUrl = localPath || m.url

			if (m.type === "image" || m.type === "gif") {
				lines.push(`![media ${i + 1}](${displayUrl})`)
			} else if (m.type === "video" || m.type === "gif-video") {
				const label =
					m.source === "reddit" ? "Reddit video (no audio track)" : "External video"
				lines.push(`[${label}](${displayUrl})`)
			}
		})
		lines.push("")
		return lines
	}

	function postToMarkdown(post, mediaMap) {
		const lines = []

		lines.push(`# ${post.title}`)
		lines.push("")
		lines.push(
			`**r/${post.subreddit.replace(/^r\//, "")}** · posted by u/${post.author}  `,
			`**Score:** ${formatScoreMd(post.score)} · **Comments:** ${
				post.commentCount ?? post.comments?.length ?? 0
			} · **Saved:** ${post.savedAt}  `,
			`**Source:** ${post.url}`
		)
		lines.push("")
		lines.push("---")
		lines.push("")

		lines.push(...renderMediaMarkdown(post, mediaMap))

		if (post.selftext && post.selftext.trim()) {
			lines.push(post.selftext.trim(), "")
		}

		lines.push(`## Comments (${post.comments?.length || 0})`, "")

		for (const comment of post.comments || []) {
			const indent = "  ".repeat(Math.min(comment.depth || 0, 8))
			const quote = ">".repeat((comment.depth || 0) + 1)
			lines.push(
				`${indent}${quote} **u/${comment.author}** · ${formatScoreMd(
					comment.score
				)} · ${comment.timeAgo || ""}`
			)
			const body = (comment.body || "").split("\n").filter(Boolean)
			for (const bodyLine of body) {
				lines.push(`${indent}${quote} ${bodyLine}`)
			}
			lines.push("")
		}

		return lines.join("\n")
	}

	function postsToMarkdown(posts, mediaMap) {
		if (posts.length === 1) return postToMarkdown(posts[0], mediaMap)

		const parts = [
			`# Reddit Saved Posts Export`,
			``,
			`${posts.length} posts · exported ${new Date().toISOString()}`,
			``,
			`---`,
			``,
		]
		posts.forEach((post, i) => {
			parts.push(postToMarkdown(post, mediaMap))
			if (i < posts.length - 1) parts.push("", "---", "")
		})
		return parts.join("\n")
	}

	// ---------- TOON (Token-Oriented Object Notation, LLM-friendly compact format) ----------

	function toonScalar(value) {
		if (value === null || value === undefined) return ""
		if (typeof value === "number" || typeof value === "boolean") return String(value)

		const str = String(value)
		const needsQuoting =
			/[",\n]/.test(str) || str.includes(": ") || str.trim() !== str || str === ""

		if (!needsQuoting) return str
		return `"${str.replace(/"/g, '""').replace(/\r?\n/g, "\\n")}"`
	}

	function isTabularArray(arr) {
		if (!Array.isArray(arr) || arr.length === 0) return false
		if (!arr.every((item) => item && typeof item === "object" && !Array.isArray(item)))
			return false

		const keys = Object.keys(arr[0])
		const keySignature = keys.slice().sort().join(",")

		return arr.every((item) => {
			if (Object.keys(item).sort().join(",") !== keySignature) return false
			return keys.every((key) => {
				const value = item[key]
				return value === null || value === undefined || typeof value !== "object"
			})
		})
	}

	function isPrimitiveArray(arr) {
		return Array.isArray(arr) && arr.every((v) => v === null || typeof v !== "object")
	}

	function encodeTOON(value, indent = 0) {
		const pad = "  ".repeat(indent)
		const lines = []

		if (!value || typeof value !== "object") {
			return `${pad}${toonScalar(value)}`
		}

		for (const [key, val] of Object.entries(value)) {
			if (Array.isArray(val)) {
				if (val.length === 0) {
					lines.push(`${pad}${key}[0]:`)
				} else if (isTabularArray(val)) {
					const fields = Object.keys(val[0])
					lines.push(`${pad}${key}[${val.length}]{${fields.join(",")}}:`)
					for (const item of val) {
						lines.push(
							`${pad}  ${fields.map((f) => toonScalar(item[f])).join(",")}`
						)
					}
				} else if (isPrimitiveArray(val)) {
					lines.push(`${pad}${key}[${val.length}]: ${val.map(toonScalar).join(",")}`)
				} else {
					lines.push(`${pad}${key}[${val.length}]:`)
					val.forEach((item, i) => {
						lines.push(`${pad}  - ${i}:`)
						lines.push(encodeTOON(item, indent + 2))
					})
				}
			} else if (val && typeof val === "object") {
				lines.push(`${pad}${key}:`)
				lines.push(encodeTOON(val, indent + 1))
			} else {
				lines.push(`${pad}${key}: ${toonScalar(val)}`)
			}
		}

		return lines.join("\n")
	}

	function toTOON(data) {
		if (Array.isArray(data)) {
			return encodeTOON({ posts: data })
		}
		return encodeTOON(data)
	}

	// ---------- PDF (via vendored jsPDF, window.jspdf.jsPDF) ----------
	// Reddit-inspired look: orange accent, vector vote arrows, grey thread lines.
	// No emoji anywhere here — see module header note.

	const PDF_COLOR = {
		orange: [255, 69, 0],
		orangeBg: [255, 237, 225],
		orangeDark: [189, 52, 0],
		downvote: [126, 147, 255],
		dark: [26, 26, 27],
		body: [35, 35, 35],
		muted: [120, 124, 126],
		rule: [230, 230, 230],
		thread: [200, 202, 204],
		link: [0, 121, 211],
	}

	function formatSavedDate(iso) {
		try {
			return new Date(iso).toLocaleDateString(undefined, {
				year: "numeric",
				month: "short",
				day: "numeric",
			})
		} catch {
			return iso || ""
		}
	}

	/** Parses **bold**, *italic*, and [text](url) into inline runs; ignores nested/edge cases. */
	function parseInlineMarkdown(text) {
		const runs = []
		let remaining = text
		const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)]+)\)/

		while (remaining.length) {
			const m = remaining.match(re)
			if (!m) {
				runs.push({ text: remaining })
				break
			}
			if (m.index > 0) runs.push({ text: remaining.slice(0, m.index) })

			if (m[1] !== undefined) runs.push({ text: m[1], bold: true })
			else if (m[2] !== undefined) runs.push({ text: m[2], italic: true })
			else if (m[3] !== undefined) runs.push({ text: m[3], url: m[4] })

			remaining = remaining.slice(m.index + m[0].length)
		}

		return runs
	}

	async function fetchImageForPdf(url) {
		const blob = await fetchAsBlob(url)
		if (!blob) return null

		try {
			const bitmap = await createImageBitmap(blob)
			const canvas = document.createElement("canvas")
			canvas.width = bitmap.width
			canvas.height = bitmap.height
			canvas.getContext("2d").drawImage(bitmap, 0, 0)
			return {
				dataUrl: canvas.toDataURL("image/png"),
				width: bitmap.width,
				height: bitmap.height,
			}
		} catch (error) {
			console.warn("RedditExport: failed to decode image for PDF", url, error)
			return null
		}
	}

	async function renderPostToPdf(doc, post, isFirst) {
		const pageWidth = doc.internal.pageSize.getWidth()
		const pageHeight = doc.internal.pageSize.getHeight()
		const margin = 40
		const maxWidth = pageWidth - margin * 2

		if (!isFirst) doc.addPage()

		doc.setFillColor(...PDF_COLOR.orange)
		doc.rect(0, 0, pageWidth, 5, "F")

		let y = margin + 6

		const ensureSpace = (lineHeight) => {
			if (y + lineHeight > pageHeight - margin) {
				doc.addPage()
				y = margin + 6
			}
		}

		function drawVoteBadge(x, yTop, score) {
			const isUp = score >= 0
			const size = 7
			doc.setFillColor(...(isUp ? PDF_COLOR.orange : PDF_COLOR.downvote))
			if (isUp) {
				doc.triangle(x, yTop + size, x + size, yTop + size, x + size / 2, yTop, "F")
			} else {
				doc.triangle(x, yTop, x + size, yTop, x + size / 2, yTop + size, "F")
			}
			doc.setFont("helvetica", "bold")
			doc.setFontSize(9.5)
			doc.setTextColor(...PDF_COLOR.body)
			const label = String(Math.abs(score))
			doc.text(label, x + size + 4, yTop + size - 1)
			return size + 4 + doc.getTextWidth(label)
		}

		function drawPill(x, yTop, text) {
			doc.setFont("helvetica", "bold")
			doc.setFontSize(9)
			const paddingX = 6
			const textW = doc.getTextWidth(text)
			const w = textW + paddingX * 2
			const h = 14
			doc.setFillColor(...PDF_COLOR.orangeBg)
			doc.roundedRect(x, yTop, w, h, 4, 4, "F")
			doc.setTextColor(...PDF_COLOR.orangeDark)
			doc.text(text, x + paddingX, yTop + h - 4.5)
			return w
		}

		/** Word-wraps mixed bold/italic/link runs across maxWidth, advancing the shared `y`. */
		function renderRichText(text, startX, lineWidth, lineHeight, fontSize) {
			const runs = parseInlineMarkdown(text)
			let x = startX
			doc.setFontSize(fontSize)
			const spaceWidth = doc.getTextWidth(" ")

			for (const run of runs) {
				doc.setFont("helvetica", run.bold ? "bold" : run.italic ? "italic" : "normal")
				doc.setTextColor(...(run.url ? PDF_COLOR.link : PDF_COLOR.body))

				const words = run.text.split(/(\s+)/).filter((w) => w !== "")
				for (const word of words) {
					if (/^\s+$/.test(word)) {
						x += spaceWidth
						continue
					}
					const w = doc.getTextWidth(word)
					if (x > startX && x + w > startX + lineWidth) {
						y += lineHeight
						ensureSpace(lineHeight)
						x = startX
					}
					if (run.url) {
						doc.textWithLink(word, x, y, { url: run.url })
					} else {
						doc.text(word, x, y)
					}
					x += w
				}
			}
			y += lineHeight
		}

		function drawLinkLine(label, url, x, lineWidth) {
			doc.setFont("helvetica", "bold")
			doc.setFontSize(9.5)
			ensureSpace(14)
			doc.setTextColor(...PDF_COLOR.link)
			for (const line of doc.splitTextToSize(label, lineWidth)) {
				doc.textWithLink(line, x, y, { url })
				y += 13
			}
		}

		// ---- title ----
		doc.setFont("helvetica", "bold")
		doc.setFontSize(16)
		doc.setTextColor(...PDF_COLOR.dark)
		for (const line of doc.splitTextToSize(post.title || "(untitled)", maxWidth)) {
			ensureSpace(20)
			doc.text(line, margin, y)
			y += 20
		}
		y += 6

		// ---- meta row ----
		ensureSpace(16)
		const subredditLabel = (post.subreddit || "").replace(/^r\//, "r/")
		let x = margin + drawPill(margin, y - 11, subredditLabel) + 8

		doc.setFont("helvetica", "normal")
		doc.setFontSize(9.5)
		doc.setTextColor(...PDF_COLOR.muted)
		const byline = `Posted by u/${post.author}`
		doc.text(byline, x, y)
		x += doc.getTextWidth(byline) + 12

		x += drawVoteBadge(x, y - 8, post.score) + 12
		doc.setTextColor(...PDF_COLOR.muted)
		const commentsLabel = `${post.comments?.length ?? post.commentCount ?? 0} comments`
		doc.text(commentsLabel, x, y)
		x += doc.getTextWidth(commentsLabel) + 12
		doc.text(`saved ${formatSavedDate(post.savedAt)}`, x, y)
		y += 16

		if (post.url) {
			drawLinkLine(post.url, post.url, margin, maxWidth)
			y += 4
		}

		doc.setDrawColor(...PDF_COLOR.rule)
		ensureSpace(10)
		doc.line(margin, y, pageWidth - margin, y)
		y += 16

		// ---- media ----
		const media = collectMediaEntries(post)
		const images = media.filter((m) => m.type === "image" || m.type === "gif")
		const others = media.filter((m) => m.type === "video" || m.type === "gif-video")

		const MAX_EMBEDDED_IMAGES = 4
		let embedded = 0
		for (const item of images.slice(0, MAX_EMBEDDED_IMAGES)) {
			if (!isFetchableMediaUrl(item.url)) continue
			const img = await fetchImageForPdf(item.url)
			if (!img) continue

			let dispW = maxWidth
			let dispH = dispW * (img.height / img.width)
			const maxH = 260
			if (dispH > maxH) {
				dispH = maxH
				dispW = dispH * (img.width / img.height)
			}

			ensureSpace(dispH + 10)
			doc.addImage(img.dataUrl, "PNG", margin, y, dispW, dispH)
			y += dispH + 10
			embedded++
		}
		if (images.length > MAX_EMBEDDED_IMAGES) {
			doc.setFont("helvetica", "italic")
			doc.setFontSize(9)
			doc.setTextColor(...PDF_COLOR.muted)
			ensureSpace(14)
			doc.text(`+ ${images.length - MAX_EMBEDDED_IMAGES} more image(s) — see full export`, margin, y)
			y += 16
		}

		for (const item of others) {
			const label =
				item.source === "reddit"
					? "Video attached (no audio track) — open link"
					: "External video/gif — open link"
			drawLinkLine(label, item.url, margin, maxWidth)
		}
		if (embedded > 0 || others.length > 0) y += 6

		// ---- selftext ----
		if (post.selftext && post.selftext.trim()) {
			const blocks = post.selftext.trim().split(/\n\n+/)
			for (const block of blocks) {
				for (const rawLine of block.split("\n")) {
					if (!rawLine.trim()) continue
					ensureSpace(15)
					const isBullet = /^[*-]\s+/.test(rawLine)
					const content = isBullet ? rawLine.replace(/^[*-]\s+/, "") : rawLine
					let startX = margin
					if (isBullet) {
						doc.setFont("helvetica", "normal")
						doc.setFontSize(11)
						doc.setTextColor(...PDF_COLOR.body)
						doc.text("•", margin, y)
						startX = margin + 12
					}
					renderRichText(content, startX, maxWidth - (startX - margin), 15, 11)
				}
				y += 6
			}
			y += 6
		}

		// ---- comments ----
		doc.setFont("helvetica", "bold")
		doc.setFontSize(13)
		doc.setTextColor(...PDF_COLOR.dark)
		ensureSpace(20)
		doc.text(`Comments (${post.comments?.length || 0})`, margin, y)
		y += 18

		for (const comment of post.comments || []) {
			const depth = Math.min(comment.depth || 0, 6)
			const indent = depth * 14
			const contentX = margin + indent
			const contentWidth = Math.max(maxWidth - indent, 100)
			const blockStartY = y - 10

			doc.setFont("helvetica", "bold")
			doc.setFontSize(9.5)
			doc.setTextColor(...PDF_COLOR.dark)
			ensureSpace(14)
			doc.text(`u/${comment.author}`, contentX, y)
			let bx = contentX + doc.getTextWidth(`u/${comment.author}`) + 8
			bx += drawVoteBadge(bx, y - 7, comment.score) + 8
			doc.setFont("helvetica", "normal")
			doc.setFontSize(9)
			doc.setTextColor(...PDF_COLOR.muted)
			doc.text(comment.timeAgo || "", bx, y)
			y += 13

			renderRichText(comment.body || "", contentX, contentWidth, 12.5, 9.5)
			y += 6

			if (depth > 0) {
				doc.setDrawColor(...PDF_COLOR.thread)
				doc.setLineWidth(1.5)
				doc.line(margin + indent - 8, blockStartY, margin + indent - 8, y - 6)
				doc.setLineWidth(1)
			}
		}
	}

	async function buildPdfDoc(posts) {
		const { jsPDF } = window.jspdf
		const doc = new jsPDF({ unit: "pt", format: "a4" })
		for (let i = 0; i < posts.length; i++) {
			await renderPostToPdf(doc, posts[i], i === 0)
		}
		return doc
	}

	// ---------- public API ----------

	const MIME = {
		json: "application/json",
		md: "text/markdown",
		toon: "text/plain",
	}

	function hasFetchableMedia(posts) {
		return posts.some((post) =>
			collectMediaEntries(post).some((m) => isFetchableMediaUrl(m.url))
		)
	}

	async function exportTextFormat(format, posts, isSingle, base) {
		const withMedia = hasFetchableMedia(posts)
		const mediaMap = withMedia ? await resolveMediaForExport(posts) : null

		if (format === "md") {
			const content = isSingle
				? postToMarkdown(posts[0], mediaMap)
				: postsToMarkdown(posts, mediaMap)
			if (mediaMap && mediaMap.size > 0) {
				const blob = await zipTextWithMedia(`${base}.md`, content, mediaMap)
				return downloadBlob(blob, `${base}.zip`)
			}
			return downloadText(content, `${base}.md`, MIME.md)
		}

		// json / toon
		const encode = format === "json" ? toJSON : toTOON
		const rawData = isSingle ? posts[0] : { posts }
		const data = mediaMap ? withMediaManifest(rawData, mediaMap) : rawData
		const content = encode(data)

		if (mediaMap && mediaMap.size > 0) {
			const blob = await zipTextWithMedia(`${base}.${format}`, content, mediaMap)
			return downloadBlob(blob, `${base}.zip`)
		}
		return downloadText(content, `${base}.${format}`, MIME[format])
	}

	async function exportPost(post, format) {
		const base = `reddit-${sanitizeFilename(post.subreddit)}-${sanitizeFilename(post.title)}`

		if (format === "pdf") {
			const doc = await buildPdfDoc([post])
			return downloadBlob(doc.output("blob"), `${base}.pdf`)
		}
		if (format === "json" || format === "md" || format === "toon") {
			return exportTextFormat(format, [post], true, base)
		}

		throw new Error(`Unknown export format: ${format}`)
	}

	async function exportPosts(posts, format) {
		const base = `reddit-saved-posts-${timestampSlug()}`

		if (format === "pdf") {
			const doc = await buildPdfDoc(posts)
			return downloadBlob(doc.output("blob"), `${base}.pdf`)
		}
		if (format === "json" || format === "md" || format === "toon") {
			return exportTextFormat(format, posts, false, base)
		}

		throw new Error(`Unknown export format: ${format}`)
	}

	return {
		sanitizeFilename,
		toJSON,
		postToMarkdown,
		postsToMarkdown,
		toTOON,
		exportPost,
		exportPosts,
	}
})()
