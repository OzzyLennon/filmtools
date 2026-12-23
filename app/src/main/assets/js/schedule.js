// Map only decimal digits and the colon. Removing arbitrary punctuation could turn 4.30 into 430 s.
export function normalizeTimeInput(text) {
    return text.replace(/[０-９：]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
}

export function clockSeconds(s) {
    s=normalizeTimeInput(s);
    if (!/^\d+(?::[0-5]\d)?$/.test(s)) return NaN;
    const parts=s.split(':').map(Number);
    return parts.length === 1 ? parts[0] : parts[0]*60+parts[1];
}

export function phaseAt(stages, remaining) {
    let end=0;
    for (let i=stages.length-1;i>=0;i--) {
        const stage=stages[i];
        if (remaining <= end+stage.ms || i === 0) {
            const left=Math.max(0,remaining-end);
            const elapsed=Math.floor((stage.ms-left)/1000);
            return { stage, index:i, left, agitate:remaining>0 && stage.agitate>0 && elapsed>0 && elapsed%stage.agitate===0 };
        }
        end+=stage.ms;
    }
}
