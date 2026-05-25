import { defineWidget, useActiveNoteContext, useNoteProperty } from "trilium:preact";
import { useState, useRef } from "trilium:preact";

import {getMessages, insertZoteroCitation, generateAndInsertReferences } from "js";

function InsertRefButton(props) {
    return (
        <button
            id="zotero-cite-fab"
            title={getMessages().fabTitle}
            onclick={insertZoteroCitation}
           {...props}>
        📚
        </button>
    );
}

function UpdateRefButton(props) {
    return (
        <button
            id="zotero-ref-fab"
            title={getMessages().refFabTitle}
            onclick={generateAndInsertReferences}
            {...props}>
            R
        </button>
    );
}

export default defineWidget({
    parent: "center-pane",
    render: () => {
        const { note } = useActiveNoteContext();
        const noteType = useNoteProperty(note, "type");
        
        const [display, setDisplay] = useState("none");
        const timeoutRef = useRef(null);

        // Events
        const handleMouseEnter = () => {
            clearTimeout(timeoutRef.current);
            setDisplay("flex");
        };
        
        const handleMouseLeave = () => {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = setTimeout(() => {
                setDisplay("none");
            }, 100);
        };

        return (
            <div style={{ display: noteType==="text"?"flex":"none" }}>
                <InsertRefButton
                    onmouseenter={handleMouseEnter}
                    onmouseleave={handleMouseLeave} />
                <UpdateRefButton
                    style={{ display: display }}
                    onmouseenter={handleMouseEnter}
                    onmouseleave={handleMouseLeave} />
            </div>
        );
    }
});