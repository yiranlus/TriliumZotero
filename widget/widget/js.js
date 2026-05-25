const userLang = (navigator.language || navigator.userLanguage || 'en').toLowerCase();
const isZh = userLang.startsWith('zh');

const messages = {
    en: {
        fabTitle: "Insert Zotero Citation",
        refFabTitle: "Update References",
        noEditor: "❌ Editor not found",
        noCitations: "⚠️ No Zotero citations found (format: zotero://...)",
        missingRefHeading: "⚠️ Please add '## Ref' or '## References'",
        inserted: items => `✅ Inserted ${items} citation(s)`,
        updated: count => `✅ References updated (${count} item(s))`,
        connectionFailed: err => `❌ Zotero connection failed: ${err.message}`,
        noSelection: "⚠️ No citation selected in Zotero",
        updateFailed: err => `❌ Update failed: ${err.message || 'Unknown error'}`
    },
    zh: {
        fabTitle: "插入 Zotero 引用",
        refFabTitle: "更新参考文献",
        noEditor: "❌ 未找到编辑器",
        noCitations: "⚠️ 未找到 Zotero 引用（格式应为 zotero://...）",
        missingRefHeading: "⚠️ 请先添加 '## Ref' 或 '## References'",
        inserted: items => `✅ 已插入 ${items} 条引用`,
        updated: count => `✅ 参考文献已更新（${count} 条）`,
        connectionFailed: err => `❌ Zotero 连接失败: ${err.message}`,
        noSelection: "⚠️ Zotero 中未选择引用",
        updateFailed: err => `❌ 更新失败: ${err.message || '未知错误'}`
    }
};

function getMessages() {
    return (isZh ? messages.zh : messages.en);
}

// === Extract valid citation keys ===
function extractCitationKeys(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const links = doc.querySelectorAll('a[href^="zotero://"]');
    const keys = new Set();

    for (const a of links) {
        const href = a.getAttribute('href');
        // if (!href || href.startsWith('zotero://auto-generated/')) continue;
        const match = href.match(/^zotero:\/\/.*\?citeKey=(.*)$/);
        if (match) keys.add(match[1]);
    }
    return Array.from(keys);
}

// === Fetch bibliography from Zotero Better BibTeX ===
async function fetchBibliographyHTML(citationKeys) {
    const url = 'http://127.0.0.1:23119/better-bibtex/json-rpc';
    const data = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            jsonrpc: "2.0",
            method: "item.bibliography",
            params: [citationKeys, { contentType: "html", id: "apa" }]
        })
    }).then(response => {
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        return response.json();
    });
    return data.result;
}

// === Update references section ===
async function generateAndInsertReferences() {
    try {
        const editor = await api.getActiveContextTextEditor();
        if (!editor) return api.showMessage(getMessages().noEditor, 3000);

        const currentHtml = editor.getData();
        const citationKeys = extractCitationKeys(currentHtml);

        if (citationKeys.length === 0) {
            return api.showMessage(getMessages().noCitations, 3000);
        }

        const rawBibHTML = await api.runAsyncOnBackendWithManualTransactionHandling(fetchBibliographyHTML, [citationKeys]);

        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = currentHtml;

        let refHeading = null;
        for (const h2 of tempDiv.querySelectorAll('h2')) {
            if (/^\s*(Ref|References)\s*$/i.test(h2.textContent)) {
                refHeading = h2;
                break;
            }
        }

        if (!refHeading) {
            return api.showMessage(getMessages().missingRefHeading, 4000);
        }

        // Remove old auto-generated content
        let next = refHeading.nextElementSibling;
        // let encounteredFirstLine = false, encounteredLastLine = false;
        while (next && !next.tagName.match(/^H[1-6]$/)) {
            const el = next;
            next = next.nextElementSibling;

            el.remove();
        }

        // Parse new bibliography
        const parser = new DOMParser();
        const bibDoc = parser.parseFromString(rawBibHTML.trim(), 'text/html');
        let entries = Array.from(bibDoc.querySelectorAll('.csl-entry'));
        if (entries.length === 0) {
            entries = Array.from(bibDoc.body.children).filter(el =>
                el.tagName === 'DIV' || el.tagName === 'P'
            );
        }

        const fragment = document.createDocumentFragment();

        // Bibliography list
        if (entries.length > 0) {
            const ul = document.createElement('ul');
            for (let i = 0; i < entries.length && i < citationKeys.length; i++) {
                const content = entries[i].innerHTML.trim();
                if (!content) continue;
                const li = document.createElement('li');
                li.innerHTML = content;
                li.className = "zotero-auto-generated";
                ul.appendChild(li);
            }
            fragment.appendChild(ul);
        }

        refHeading.after(fragment);
        editor.setData(tempDiv.innerHTML);
        api.showMessage(getMessages().updated(citationKeys.length), 3000);
    } catch (e) {
        console.error("[Zotero Plugin] Update failed:", e);
        api.showMessage(getMessages().updateFailed(e), 5000);
    }
}

// === Insert citation (CKEditor-safe) ===
async function insertZoteroCitation() {
    let result;
    try {
        result = await api.runAsyncOnBackendWithManualTransactionHandling(async () => {
            const data = await fetch(
                'http://127.0.0.1:23119/better-bibtex/cayw?format=json'
            ).then(response => {
                if (!response.ok) {
                    throw new Error(`HTTP error! Status: ${response.status}`);
                }
                return response.json();
            });
            return data;
        });
    } catch (e) {
        return api.showMessage(getMessages().connectionFailed(e), 5000);
    }

    if (!Array.isArray(result) || result.length === 0) {
        return api.showMessage(getMessages().noSelection, 3000);
    }

    const editor = await api.getActiveContextTextEditor();
    if (!editor) return api.showMessage(getMessages().noEditor, 3000);

    editor.model.change(writer => {
        const items = [];
        for (const item of result) {
            try {
                const data = item.item;
                const creators = data.creators || [];
                const lastName = creators[0]?.lastName || 'Unknown';
                let year = 'n.d.';
                if (data.date) {
                    const match = data.date.match(/\b\d{4}\b/);
                    year = match ? match[0] : 'n.d.';
                }
                const displayText = `${lastName}, ${year}`;
                // const title = data.title || '';
                const citeKey = item.citationKey || data.itemKey || 'unknown';
                const href = `zotero://select/library/items/${encodeURIComponent(data.itemKey)}?citeKey=${encodeURIComponent(citeKey)}`;
                items.push({ displayText, href });
            } catch (err) {
                console.warn("[Zotero Plugin] Failed to process citation:", item, err);
                items.push({ displayText: "Error", href: "#" });
            }
        }

        if (items.length === 0) return;

        const paragraph = writer.createElement('paragraph');
        writer.appendText(' (', paragraph);

        for (let i = 0; i < items.length; i++) {
            const { displayText, href } = items[i];
            const textNode = writer.createText(displayText);
            writer.setAttribute('linkHref', href, textNode);
            writer.append(textNode, paragraph);

            if (i < items.length - 1) {
                writer.appendText('; ', paragraph);
            }
        }

        writer.appendText(') ', paragraph);
        editor.model.insertContent(paragraph);
    });

    api.showMessage(getMessages().inserted(result.length), 3000);
    setTimeout(generateAndInsertReferences, 600);
}

module.exports = {
    getMessages,
    insertZoteroCitation,
    generateAndInsertReferences
}