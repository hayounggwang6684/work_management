// 사진 그리드 — 한 페이지 6칸(2열×3행) 또는 4칸(가로 2열×2행, options.perPage), 칸마다 캡션. 서비스레포트 사진 페이지의 화면 편집용.
// 입력: ① 파일 드래그앤드롭 ② 우클릭 메뉴 [입력] ③ 빈칸 더블클릭 → 모두 파일 선택/드롭 후 같은 경로로 저장.
// 우클릭 메뉴: 입력 / 수정 / 대치(다른 사진으로 교체) / 제거 / 새 항목. 사진 더블클릭 = 수정(photo_editor.js).
// 챕터 복사: 소제목 구간 하나를 사진·캡션·제목째 문서 끝에 새 챕터로 복사 — 1호기/2호기처럼 내용이 같고 사진만 다를 때 복사한 뒤 사진만 대치한다.
// 칸에 맞추는 방식(cover/contain)은 출력과 같은 PDM_LAYOUT.photoFit 을 따른다 (화면 = 인쇄 결과).
// 소제목 구간: 제목이 입력된 페이지는 새 항목(구간)의 시작이다. 한 구간에 사진을 더 넣거나 중간에 끼우거나 빼도 뒤 구간의 사진은 밀리지 않고,
//   구간이 가득 차면 그 구간 끝에 페이지가 하나 추가되며 뒤 구간이 한 페이지씩 뒤로 간다 (서버 pdm_insert_photo_page — 사진과 저장된 페이지 제목이 함께 밀림).
// 의존: dom.js(h, showContextMenu, showChoice, blobToDataURL), photo_editor.js, print_layout.js(PDM_LAYOUT), print_logic.js(PrintLogic), eel
const PhotoGrid = (() => {
    const UPLOAD_EDGE = 1600;   // 전송 전 긴 변 축소 (서버도 동일 상한으로 다시 처리)

    // 칸 밖에 파일을 떨어뜨리면 브라우저가 앱을 떠나 이미지를 열어버리므로 전역에서 막는다.
    for (const ev of ['dragover', 'drop']) {
        window.addEventListener(ev, e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
    }

    // 큰 사진은 전송 전에 줄인다 (EXIF 회전은 브라우저가 적용). 실패하면 원본을 그대로 보내 서버가 판정.
    async function toUploadData(file) {
        try {
            const bmp = await createImageBitmap(file);
            const scale = Math.min(1, UPLOAD_EDGE / Math.max(bmp.width, bmp.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(bmp.width * scale);
            canvas.height = Math.round(bmp.height * scale);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
            bmp.close();
            const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85));
            return blobToDataURL(blob);
        } catch (_) {
            return blobToDataURL(file);
        }
    }

    // options: {docId, pageTitles, perPage(6|4, 기본 6), onTouched(updatedAt)}
    function create(options) {
        const { docId, onTouched } = options;
        const perPage = options.perPage === 4 ? 4 : 6;           // 6장 = 세로 페이지, 4장 = 가로 페이지 (출력과 같은 기준)
        const pageTitles = { ...(options.pageTitles || {}) };
        const bySlot = new Map();       // slotIndex → {id, caption, thumb, ...}
        const thumbs = new Map();       // photoId → thumb data URI (캐시)
        const status = h('span', { class: 'text-sm text-slate-500' });
        const pagesEl = h('div', { class: 'space-y-6' });
        const root = h('div', {}, h('div', { class: 'mb-2 h-5' }, status), pagesEl);
        let busy = false;
        let minPages = 1;               // [새 페이지] 로 늘린 페이지 수 (사진이 없어도 보여 준다 — 앞 페이지를 다 채우지 않고 다음 페이지에 넣을 때)

        const say = msg => { status.textContent = msg; };
        const touched = r => { if (r.updatedAt && onTouched) onTouched(r.updatedAt); };

        async function reload() {
            const r = await eel.pdm_list_photos(docId, [...thumbs.keys()])();
            if (!r.success) { say('⚠ ' + r.message); return; }
            for (const p of r.photos) if (p.thumb) thumbs.set(p.id, p.thumb);
            bySlot.clear();
            for (const p of r.photos) bySlot.set(p.slotIndex, { ...p, thumb: thumbs.get(p.id) });
            render();
        }

        const lastSlot = () => Math.max(-1, ...bySlot.keys());
        // 이 칸이 속한 구간의 끝 칸 번호 (다음 구간 첫 칸). 마지막 구간이면 null = 끝까지
        const sectionEnd = slot => {
            const end = PrintLogic.sectionOf(pageTitles, Math.floor(slot / perPage)).endPage;
            return end === null ? null : end * perPage;
        };
        // 구간 끝(endSlot) 앞에 빈 페이지를 끼워 그 구간을 한 페이지 늘린다. 뒤 구간은 한 페이지씩 밀리고 저장된 제목도 같이 밀린다.
        async function extendSection(endSlot) {
            const before = endSlot / perPage;
            const r = await eel.pdm_insert_photo_page(docId, before, perPage)();
            if (!r.success) { say('⚠ ' + r.message); return false; }
            const shifted = PrintLogic.shiftTitles(pageTitles, before);
            for (const k of Object.keys(pageTitles)) delete pageTitles[k];
            Object.assign(pageTitles, shifted);
            touched(r);
            await reload();
            return true;
        }

        async function addFiles(startSlot, files) {
            const images = [...files].filter(f => f.type.startsWith('image/'));
            if (!images.length) { say('이미지 파일만 입력할 수 있습니다.'); return; }
            if (busy) return;
            busy = true;
            let ok = 0, last = '';
            try {
                let slot = startSlot;
                for (const file of images) {
                    const plan = PrintLogic.planPhotoAdd(new Set(bySlot.keys()), slot, startSlot, perPage, pageTitles);
                    slot = plan.slot;
                    if (plan.extendAt !== null) {                         // 이 구간이 가득 참 → 구간 끝에 페이지를 추가 (뒤 구간으로 넘어가지 않는다)
                        if (!await extendSection(plan.extendAt)) { last = '페이지를 추가하지 못했습니다'; break; }
                    }
                    say(`입력 중… ${ok + 1}/${images.length}`);
                    const r = await eel.pdm_add_photo(docId, slot, await toUploadData(file))();
                    if (r.success) { ok++; bySlot.set(slot, r.photo); thumbs.set(r.photo.id, r.photo.thumb); touched(r); }
                    else last = r.message;
                }
            } finally { busy = false; }
            say(last ? `⚠ ${ok}장 입력, 실패: ${last}` : `${ok}장 입력됨`);
            render();
        }

        function pickFiles(slot) {
            const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
            input.addEventListener('change', () => addFiles(slot, input.files));
            input.click();
        }

        async function removeAt(slot) {
            const end = sectionEnd(slot);                                  // 당기기는 같은 구간 안에서만
            const hasLater = [...bySlot.keys()].some(s => s > slot && (end === null || s < end));
            const choice = await showChoice('사진 제거',
                hasLater ? '뒤에 있는 사진을 앞으로 당길까요, 빈칸으로 둘까요?' : '이 사진을 제거할까요?',
                hasLater
                    ? [{ label: '뒤 사진 당기기', value: 'pull', primary: true }, { label: '빈칸 유지', value: 'keep' }, { label: '취소', value: null }]
                    : [{ label: '제거', value: 'keep', primary: true }, { label: '취소', value: null }]);
            if (!choice) return;
            const r = await eel.pdm_remove_photo(docId, slot, choice === 'pull', end)();
            if (!r.success) { say('⚠ ' + r.message); return; }
            touched(r);
            await reload();
            say('제거됨');
        }

        async function insertBlank(slot) {
            let end = sectionEnd(slot);                                    // 밀기는 같은 구간 안에서만
            if (end !== null && bySlot.has(end - 1)) {                     // 구간 마지막 칸까지 차 있으면 먼저 페이지를 추가
                if (!await extendSection(end)) return;
                end += perPage;
            }
            const r = await eel.pdm_insert_blank_slot(docId, slot, end)();
            if (!r.success) { say('⚠ ' + r.message); return; }
            touched(r);
            await reload();
            say('빈 칸을 추가했습니다');
        }

        // 편집기에서 저장/복원하면 썸네일이 바뀌므로 캐시를 비우고 다시 불러온다.
        function editPhoto(photo) {
            PhotoEditor.open({
                docId, photo, frameAspect: PrintLogic.PHOTO_GEOMETRY[perPage].photo.w / PrintLogic.PHOTO_GEOMETRY[perPage].photo.h,       // 출력 사진칸 비율 (6장 4:3, 4장 16:9)
                onSaved: async r => { touched(r); thumbs.delete(photo.id); await reload(); say('사진을 수정했습니다'); },
            });
        }

        // 대치: 파일을 골라 이 사진을 다른 사진으로 바꾼다 (칸·캡션은 그대로)
        function replacePhoto(photo) {
            const input = h('input', { type: 'file', accept: 'image/*' });
            input.addEventListener('change', async () => {
                const file = input.files[0];
                if (!file) return;
                if (!file.type.startsWith('image/')) { say('이미지 파일만 선택할 수 있습니다.'); return; }
                say('대치 중…');
                const r = await eel.pdm_replace_photo(docId, photo.id, await toUploadData(file))();
                if (!r.success) { say('⚠ ' + r.message); return; }
                touched(r);
                thumbs.delete(photo.id);
                await reload();
                say('사진을 대치했습니다');
            });
            input.click();
        }

        // 챕터 복사: 챕터가 하나면 그것을, 여럿이면 고른 챕터를 문서 끝에 새 챕터로 복사한다
        async function copyChapter() {
            const total = Math.floor(lastSlot() / perPage) + 1;
            const chapters = lastSlot() < 0 ? [] : PrintLogic.chaptersOf(pageTitles, total);
            if (!chapters.length) { say('복사할 사진이 없습니다.'); return; }
            const name = (c, i) => `챕터 ${i + 1}${String(pageTitles[c.startPage] || '').trim() ? ` (${String(pageTitles[c.startPage]).trim()})` : ''}`;
            let index = 0;
            if (chapters.length > 1) {
                const picked = await showChoice('챕터 복사', '어느 챕터를 복사할까요? 사진·캡션·제목이 문서 끝에 새 챕터로 복사됩니다.',
                    [...chapters.map((c, i) => ({ label: name(c, i), value: i })), { label: '취소', value: null }]);
                if (picked === null || picked === undefined) return;
                index = picked;
            } else if (await showChoice('챕터 복사', `${name(chapters[0], 0)} 전체를 복사해 새 챕터로 만들까요? 복사한 뒤 사진만 우클릭 [대치]로 바꾸면 됩니다.`,
                [{ label: '복사', value: true, primary: true }, { label: '취소', value: false }]) !== true) return;
            const c = chapters[index];
            const r = await eel.pdm_copy_photo_chapter(docId, c.startPage, c.endPage, perPage, { ...pageTitles })();
            if (!r.success) { say('⚠ ' + r.message); return; }
            const added = Object.entries(r.pageTitles).filter(([k]) => Number(k) >= r.newStartPage);        // 복사본 제목만 화면 제목에 반영 (앞 페이지의 저장 전 제목은 그대로)
            for (const [k, v] of added) pageTitles[k] = v;
            touched(r);
            await reload();
            say(`${name(c, index)}을(를) 복사했습니다 (${r.copied}장) — 사진을 우클릭 [대치]로 바꾸세요`);
            pagesEl.children[r.newStartPage]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        function menuFor(slot, e) {
            e.preventDefault();
            const photo = bySlot.get(slot);
            showContextMenu(e.clientX, e.clientY, [
                { label: '입력', disabled: !!photo, onClick: () => pickFiles(slot) },
                { label: '수정', disabled: !photo, onClick: () => editPhoto(photo) },
                { label: '대치', disabled: !photo, onClick: () => replacePhoto(photo) },
                { label: '제거', disabled: !photo, onClick: () => removeAt(slot) },
                { label: '새 항목', disabled: !photo && lastSlot() < slot, onClick: () => insertBlank(slot) },
            ]);
        }

        function slotEl(slot) {
            const photo = bySlot.get(slot);
            const frame = h('div', {
                class: (perPage === 4 ? 'aspect-video' : 'aspect-[4/3]') + ' border-2 rounded flex items-center justify-center overflow-hidden bg-slate-50 select-none ' +
                       (photo ? 'border-slate-300' : 'border-dashed border-slate-300 text-slate-400 text-xs'),
                title: photo ? '더블클릭: 수정 · 우클릭: 수정/제거/새 항목' : '더블클릭 또는 파일을 끌어다 놓기 · 우클릭: 입력',
            }, photo
                ? h('img', { src: photo.thumb, draggable: 'false',
                    class: 'w-full h-full ' + (PDM_LAYOUT.photoFit === 'cover' ? 'object-cover' : 'object-contain') })
                : h('span', {}, '더블클릭 / 드래그 / 우클릭'));
            const caption = h('input', {
                class: 'mt-1 w-full border border-slate-300 rounded px-2 py-1 text-xs text-center disabled:bg-slate-100',
                placeholder: photo ? '캡션' : '', value: photo?.caption || '', disabled: !photo, maxlength: 200,
            });
            caption.addEventListener('change', async () => {
                const r = await eel.pdm_set_photo_caption(docId, photo.id, caption.value.trim())();
                if (r.success) { photo.caption = caption.value.trim(); touched(r); } else say('⚠ ' + r.message);
            });
            const cell = h('div', {}, frame, caption);
            cell.addEventListener('contextmenu', e => menuFor(slot, e));
            frame.addEventListener('dblclick', () => (photo ? editPhoto(photo) : pickFiles(slot)));
            frame.addEventListener('dragover', e => { e.preventDefault(); frame.classList.add('ring-2', 'ring-blue-500'); });
            frame.addEventListener('dragleave', () => frame.classList.remove('ring-2', 'ring-blue-500'));
            frame.addEventListener('drop', e => {
                e.preventDefault();
                frame.classList.remove('ring-2', 'ring-blue-500');
                addFiles(slot, e.dataTransfer.files);
            });
            return cell;
        }

        function pageEl(page) {
            const title = h('input', {
                class: 'w-full border border-slate-400 bg-sky-50 rounded px-2 py-1 text-sm text-center font-bold',
                placeholder: `페이지 ${page + 1} 제목 (비우면 출력에 제목 띠가 나오지 않음)`, value: pageTitles[page] || '',
            });
            title.addEventListener('input', () => { pageTitles[page] = title.value; });
            const cells = [];
            for (let i = 0; i < perPage; i++) cells.push(slotEl(page * perPage + i));
            return h('div', { class: 'border border-slate-200 rounded p-3' },
                h('div', { class: 'text-xs text-slate-400 mb-1' }, `사진 페이지 ${page + 1}${perPage === 4 ? ' (가로)' : ''}`),
                title, h('div', { class: 'grid grid-cols-2 gap-3 mt-2' }, cells));
        }

        function render() {
            pagesEl.replaceChildren(...Array.from({ length: pageCount() }, (_, p) => pageEl(p)));
        }

        // 마지막 페이지가 가득 차면 새 페이지 하나 더, [새 페이지] 로 늘린 만큼은 비어 있어도 유지
        const pageCount = () => Math.max(Math.floor((lastSlot() + 1) / perPage) + 1, minPages);

        // 지금 마지막 페이지 뒤에 빈 페이지를 하나 더 만든다. 앞 페이지의 남은 칸은 비워 둔 채 다음 페이지부터 사진을 넣을 수 있다.
        function addPage() {
            minPages = pageCount() + 1;
            render();
            pagesEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        const loaded = reload();
        return {
            el: root,
            ready: loaded,                // 사진 목록을 처음 불러온 뒤 resolve (INDEX 자동 채우기 등이 기다린다)
            // 비어 있지 않은 페이지 제목만 (header.pageTitles 로 저장)
            getPageTitles: () => Object.fromEntries(Object.entries(pageTitles).filter(([, v]) => v.trim())),
            reload, addPage, copyChapter,
            // 지금 사진/챕터 제목으로 만든 표지 INDEX 줄 (부품사진첩 편집기의 [챕터 제목으로 채우기])
            indexSuggestion: () => PrintLogic.albumIndexLines(PrintLogic.photoPages([...bySlot.values()], perPage), pageTitles),
        };
    }

    return { create };
})();
