App.Pages.youtube = async function(targetScriptId = null) {
    if (window.ytVideoTypeMode !== 'short') {
        window.ytVideoTypeMode = 'long';
    }

    const user = Auth.getCurrentUser();
    if (!user || user.role !== 'admin') {
        App.mount('<div class="card" style="margin-top:24px; padding: 40px; text-align:center;"><h3 class="card-title">アクセス権限がありません</h3><p style="color:var(--text-secondary); margin-top: 16px;">YouTubeは管理者のみ閲覧可能です。</p></div>');
        return;
    }

    // 「動画進捗」の画面は廃止した(データは残してある)。以前の画面の記憶が残っていても、台本作成を開く
    if (window.ytActiveTab === 'video') window.ytActiveTab = 'script';
    let activeTab = targetScriptId ? 'script' : (window.ytActiveTab || 'script');
    if (targetScriptId) {
        window.ytActiveTab = 'script';
    }
    let videoTypeTab = window.ytVideoTypeMode || 'long';

    // 台本の進捗状態(作成中 → 撮影待ち → 編集待ち → 投稿済み)。未設定の台本は「作成中」として扱う
    const SCRIPT_STATUSES = [
        { value: '作成中',   color: '#495057', bg: '#F1F3F5', border: '#ADB5BD', icon: 'ph-pencil-simple' },
        { value: '撮影待ち', color: '#C2410C', bg: '#FFF4E6', border: '#FD7E14', icon: 'ph-video-camera' },
        { value: '編集待ち', color: '#5F3DC4', bg: '#F3F0FF', border: '#845EF7', icon: 'ph-scissors' },
        { value: '投稿済み', color: '#2B8A3E', bg: '#EBFBEE', border: '#40C057', icon: 'ph-check-circle' },
    ];
    const scriptStatusOf = (sc) => (SCRIPT_STATUSES.some(x => x.value === sc?.status) ? sc.status : '作成中');
    const scriptStatusDef = (v) => SCRIPT_STATUSES.find(x => x.value === v) || SCRIPT_STATUSES[0];
    const escHtml = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let selectedChannelId = window.ytSelectedChannelId || null;
    let selectedLineId = window.ytSelectedLineId || null;

    const channels = await Store.getYTChannels();
    let lines = await Store.getYTLines();
    let videos = selectedChannelId ? await Store.getYTVideos(selectedChannelId) : [];
    
    const settingsData = await Store.getCustomers('settings');
    const apiSettingsRow = settingsData.find(d => d.type === 'youtube_api_key');
    const apiKey = apiSettingsRow ? apiSettingsRow.key : '';

    const getHtml = () => `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:24px; flex-wrap:wrap; gap:16px;">
            <div style="display:flex; align-items:center; gap:16px;">
                <h2 style="font-size:1.5rem; margin:0;">YouTube 管理</h2>
            </div>
            <div style="display:flex; gap:8px;">
                <button class="btn-sm ${activeTab === 'script' ? 'btn-primary' : 'btn-secondary'}" onclick="window.ytActiveTab='script'; App.navigate('youtube')"><i class="ph ph-notebook"></i> 台本作成</button>
                <button class="btn-sm ${activeTab === 'line' ? 'btn-primary' : 'btn-secondary'}" onclick="window.ytActiveTab='line'; App.navigate('youtube')"><i class="ph ph-chat-circle-dots"></i> 公式LINE</button>
                <button class="btn-success btn-sm" onclick="syncAllChannels()"><i class="ph ph-arrows-clockwise"></i> 全てのChを一括更新</button>
                <button class="btn-secondary btn-sm" onclick="document.getElementById('yt-channel-modal').classList.add('active')"><i class="ph ph-plus"></i> チャンネル追加</button>
            </div>
        </div>

        ${activeTab === 'video' ? renderVideoTab() : (activeTab === 'script' ? renderScriptTab() : renderLineTab())}

        <!-- Modals -->
        <div class="modal-overlay" id="yt-channel-modal">
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">チャンネル登録・更新</h3>
                    <button class="modal-close" onclick="document.getElementById('yt-channel-modal').classList.remove('active')"><i class="ph ph-x"></i></button>
                </div>
                <form id="yt-add-channel-form">
                    <input type="hidden" id="c-id">
                    <div class="form-group"><label>チャンネル名</label><input type="text" id="c-name" required></div>
                    <div class="form-group"><label>チャンネル登録者数</label><input type="number" id="c-subs" required></div>
                    <div class="form-group"><label>URL</label><input type="url" id="c-url" required></div>
                    <div class="form-group"><label>メールアドレス</label><input type="email" id="c-email" required></div>
                    <div class="form-group"><label>パスワード</label><input type="text" id="c-pass" required></div>
                    <button type="submit" class="btn-primary w-100">登録 / 更新</button>
                </form>
            </div>
        </div>

        <div class="modal-overlay" id="yt-video-add-modal">
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">動画追加・基本情報編集</h3>
                    <button class="modal-close" onclick="document.getElementById('yt-video-add-modal').classList.remove('active')"><i class="ph ph-x"></i></button>
                </div>
                <form id="yt-add-video-form">
                    <input type="hidden" id="v-id">
                    <div class="form-group"><label>動画タイトル</label><input type="text" id="v-title" required></div>
                    <div class="form-group"><label>投稿日</label><input type="date" id="v-date" required></div>
                    <div class="form-group"><label>再生数</label><input type="number" id="v-views" required></div>
                    <div class="form-group"><label>インプレッション数</label><input type="number" id="v-imps" required></div>
                    <div class="form-group"><label>クリック率 (%)</label><input type="number" step="0.1" id="v-ctr" required></div>
                    <div class="form-group"><label>キーワード</label><input type="text" id="v-kw" placeholder="カンマ区切りで入力"></div>
                    <button type="submit" class="btn-primary w-100">保存</button>
                </form>
            </div>
        </div>

        <div class="modal-overlay" id="yt-video-update-modal">
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">動画の最新数値を更新</h3>
                    <button class="modal-close" onclick="document.getElementById('yt-video-update-modal').classList.remove('active')"><i class="ph ph-x"></i></button>
                </div>
                <form id="yt-update-video-form">
                    <input type="hidden" id="uv-id">
                    <div class="form-group"><label>当日の日付</label><input type="date" id="uv-date" value="${new Date().toISOString().slice(0,10)}" required></div>
                    <div class="form-group"><label>最新 再生数</label><input type="number" id="uv-views" required></div>
                    <div class="form-group"><label>最新 インプレッション数</label><input type="number" id="uv-imps" required></div>
                    <div class="form-group"><label>最新 クリック率 (%)</label><input type="number" step="0.1" id="uv-ctr" required></div>
                    <button type="submit" class="btn-primary w-100">数値を更新する</button>
                </form>
            </div>
        </div>

        <div class="modal-overlay" id="yt-line-modal">
            <div class="modal-content">
                <div class="modal-header">
                    <h3 class="modal-title">公式LINE登録・更新</h3>
                    <button class="modal-close" onclick="document.getElementById('yt-line-modal').classList.remove('active')"><i class="ph ph-x"></i></button>
                </div>
                <form id="yt-add-line-form">
                    <input type="hidden" id="l-id">
                    <div class="form-group"><label>LINE名</label><input type="text" id="l-name" required></div>
                    <div class="form-group"><label>連携チャンネル</label>
                        <select id="l-channel" required>
                            ${channels.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group"><label>当日の日付</label><input type="date" id="l-date" value="${new Date().toISOString().slice(0,10)}" required></div>
                    <div class="form-group"><label>LINE登録者数</label><input type="number" id="l-subs" required></div>
                    <button type="submit" class="btn-primary w-100">登録 / 数値更新</button>
                </form>
            </div>
        </div>


    `;

    function renderVideoTab() {
        let html = `
            <div class="card" style="margin-bottom: 24px;">
                <div class="form-group" style="margin-bottom:0;">
                    <label>対象のチャンネルを選択</label>
                    <select onchange="window.ytSelectedChannelId = this.value; App.navigate('youtube')">
                        <option value="">--選択してください--</option>
                        ${channels.map(c => `<option value="${c.id}" ${selectedChannelId == c.id ? 'selected':''}>${c.name}</option>`).join('')}
                    </select>
                </div>
            </div>
        `;

        if (!selectedChannelId) {
            html += `<div style="text-align:center; padding:40px; color:var(--text-secondary);">チャンネルを選択してください。</div>`;
            return html;
        }

        const channel = channels.find(c => c.id == selectedChannelId);
        if (channel) {
            html += `
                <div class="card" style="margin-bottom: 24px; display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <h3 style="font-size:1.2rem; margin-bottom:8px;">${channel.name}</h3>
                        <p style="color:var(--text-secondary); font-size:0.9rem;">
                            登録者数: <strong style="color:var(--text-primary);">${channel.subs}</strong> | 
                            <a href="${channel.url}" target="_blank" style="color:var(--info);">URL</a> | 
                            ${channel.email}
                        </p>
                    </div>
                    <div>
                        <button class="btn-secondary btn-sm" onclick="editChannel(${channel.id})">チャンネル情報を編集</button>
                        <button class="btn-primary btn-sm" onclick="document.getElementById('yt-video-add-modal').classList.add('active')">
                            <i class="ph ph-video-camera"></i> 新規動画を追加
                        </button>
                        <button class="btn-success btn-sm" onclick="syncChannelVideos(${channel.id})" style="margin-left:8px;" title="APIキーが必要です">
                            <i class="ph ph-arrows-clockwise"></i> 最新動画を自動取得
                        </button>
                    </div>
                </div>
                
                <script>
                    // 自動更新：最後に更新された日付をチェックし、今日まだなら自動で同期を実行
                    (async () => {
                        const channelId = "${channel.id}";
                        const lastSyncKey = "yt_sync_" + channelId;
                        const today = new Date().toISOString().slice(0, 10);
                        if (localStorage.getItem(lastSyncKey) !== today) {
                            console.log("YouTube自動同期を開始します...");
                            await window.syncChannelVideos(channelId, true);
                            localStorage.setItem(lastSyncKey, today);
                            // 同期完了後に画面をリフレッシュ（数値反映のため）
                            App.navigate('youtube');
                        }
                    })();
                </script>
            `;
        }

        if (videos.length === 0) {
            html += `<div style="text-align:center; padding:24px; color:var(--text-secondary);">動画がまだ追加されていません。</div>`;
        } else {
            const longVids = videos.filter(v => v.isShort !== true);
            const shortVids = videos.filter(v => v.isShort === true);
            
            const renderVideoGrid = (vids) => {
                if(vids.length === 0) return '<p style="color:var(--text-secondary); margin-bottom: 24px;">該当の動画がありません。</p>';
                let out = `<div class="grid grid-2" style="margin-bottom: 32px;">`;
                vids.forEach((v) => {
                    const h = v.history || [];
                    const first = h[0] || { views: v.views, imps: v.imps, ctr: v.ctr, date: v.date };
                    const latest = h[h.length - 1] || first;
                    
                    const viewsDiff = latest.views - first.views;
                    const impsDiff = latest.imps - first.imps;
                    const ctrDiff = (latest.ctr - first.ctr).toFixed(1);

                    const isId = v.kw && v.kw.length === 11;
                    const thumbUrl = isId ? `https://i.ytimg.com/vi/${v.kw}/mqdefault.jpg` : 'https://via.placeholder.com/120x68?text=No+Image';

                    out += `
                        <div class="card">
                            <div style="display:flex; gap:12px; margin-bottom:12px; align-items:flex-start;">
                                <img src="${thumbUrl}" style="width:120px; height:68px; object-fit:cover; border-radius:4px; flex-shrink:0;">
                                <div style="flex:1;">
                                    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                                        <h4 style="font-size:1rem; line-height:1.4; margin-bottom:4px;">${v.title}</h4>
                                        <div style="display:flex; flex-direction:column; gap:4px; margin-left:8px;">
                                            <button class="btn-success btn-sm p-1" style="font-size:0.75rem;" onclick="openScriptEditor(${v.id})"><i class="ph ph-notebook"></i> 台本作成</button>
                                            <button class="btn-primary btn-sm p-1" style="font-size:0.75rem;" onclick="updateVideoData(${v.id})">数値更新</button>
                                            <button class="btn-secondary btn-sm p-1" style="font-size:0.75rem;" onclick="editVideo(${v.id})">編集</button>
                                        </div>
                                    </div>
                                    <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0px;">
                                        投稿日: ${v.date} ${!isId ? '| KW: '+(v.kw||'-') : ''}
                                    </p>
                                </div>
                            </div>
                            
                            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap:8px; margin-bottom: 24px;">
                                <div style="background:var(--bg-tertiary); padding:12px 4px; border-radius:4px; text-align:center;">
                                    <div style="font-size:0.75rem; color:var(--text-secondary); white-space:nowrap;">最新再生数</div>
                                    <div style="font-weight:bold; font-size:1.1rem; margin: 4px 0;">${latest.views.toLocaleString()}</div>
                                    <div style="font-size:0.75rem; color:${viewsDiff >= 0 ? 'var(--success)':'var(--danger)'};">${viewsDiff >= 0 ? '+' : ''}${viewsDiff.toLocaleString()}</div>
                                </div>
                                <div style="background:var(--bg-tertiary); padding:12px 4px; border-radius:4px; text-align:center;">
                                    <div style="font-size:0.75rem; color:var(--text-secondary); white-space:nowrap;">インプレッション</div>
                                    <div style="font-weight:bold; font-size:1.1rem; margin: 4px 0;">${latest.imps.toLocaleString()}</div>
                                    <div style="font-size:0.75rem; color:${impsDiff >= 0 ? 'var(--success)':'var(--danger)'};">${impsDiff >= 0 ? '+' : ''}${impsDiff.toLocaleString()}</div>
                                </div>
                                <div style="background:var(--bg-tertiary); padding:12px 4px; border-radius:4px; text-align:center;">
                                    <div style="font-size:0.75rem; color:var(--text-secondary); white-space:nowrap;">最新CTR</div>
                                    <div style="font-weight:bold; font-size:1.1rem; margin: 4px 0;">${latest.ctr}%</div>
                                    <div style="font-size:0.75rem; color:${ctrDiff >= 0 ? 'var(--success)':'var(--danger)'};">${ctrDiff >= 0 ? '+' : ''}${ctrDiff}%</div>
                                </div>
                            </div>

                            ${h.length > 1 ? `
                                <div style="height: 150px; width: 100%; position:relative;">
                                    <canvas id="chart-v-${v.id}"></canvas>
                                </div>
                            ` : '<div style="font-size:0.8rem; color:var(--text-secondary); text-align:center;">数値を更新すると推移グラフが表示されます。</div>'}
                        </div>
                    `;
                });
                out += `</div>`;
                return out;
            };
            
            html += `
                <div style="margin-bottom: 16px; display:flex; gap:8px;">
                    <button class="btn-sm ${videoTypeTab === 'long' ? 'btn-primary' : 'btn-secondary'}" onclick="window.ytVideoTypeMode='long'; App.navigate('youtube')">長尺動画</button>
                    <button class="btn-sm ${videoTypeTab === 'short' ? 'btn-primary' : 'btn-secondary'}" onclick="window.ytVideoTypeMode='short'; App.navigate('youtube')">ショート動画</button>
                </div>
            `;

            if(videoTypeTab === 'long') {
                html += renderVideoGrid(longVids);
            } else {
                html += renderVideoGrid(shortVids);
            }
        }
        return html;
    }

    function renderLineTab() {
        let html = `
            <div class="card" style="margin-bottom: 24px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
                <div class="form-group" style="margin-bottom:0; flex:1;">
                    <label>対象の公式LINE (UTAGE連携) を選択</label>
                    <select onchange="window.ytSelectedLineId = this.value; App.navigate('youtube')" style="max-width: 400px;">
                        <option value="">-- LINEを選択してください --</option>
                        ${lines.map(l => `<option value="${l.id}" ${selectedLineId == l.id ? 'selected':''}>${l.name}</option>`).join('')}
                    </select>
                </div>
                <div style="display:flex; gap:8px;">
                    <button class="btn-success" onclick="syncLINERealtime()"><i class="ph ph-arrows-clockwise"></i> LINEから最新情報を同期</button>
                    <button class="btn-secondary" onclick="addLine()"><i class="ph ph-plus"></i> 手動追加</button>
                </div>
            </div>
        `;

        if (!selectedLineId) {
            html += `<div style="text-align:center; padding:40px; color:var(--text-secondary);">上に表示されているプルダウンから公式LINEを選択してください。</div>`;
            return html;
        }

        const line = lines.find(x => x.id == selectedLineId);
        if (!line) return html;

        const channel = channels.find(c => c.id == line.channelId);
        const channelName = channel ? channel.name : '不明なチャンネル';
        const channelSubs = channel ? channel.subs : 0;
        
        const h = line.history || [];
        const latestInfo = h[h.length - 1] || { subs: 0 };

        // UTAGE連携の登録経路モックデータ（API接続後に本データに差し替え）
        const mockRoutes = [
            { name: "YouTube動画 概要覧", value: Math.floor(latestInfo.subs * 0.6) },
            { name: "YouTubeショート", value: Math.floor(latestInfo.subs * 0.25) },
            { name: "その他 / 不明", value: latestInfo.subs - Math.floor(latestInfo.subs * 0.6) - Math.floor(latestInfo.subs * 0.25) }
        ];

        html += `
            <div class="grid grid-2" style="gap:24px;">
                <!-- 左：基本数値と推移グラフ -->
                <div class="card">
                    <div style="display:flex; justify-content:space-between; margin-bottom:16px;">
                        <div>
                            <h3 style="font-size:1.3rem; margin-bottom:4px; color:var(--primary-dark);"><i class="ph ph-chats-circle"></i> ${line.name}</h3>
                            <p style="font-size:0.85rem; color:var(--text-secondary);">紐づけCh: ${channelName}</p>
                        </div>
                        <button class="btn-secondary btn-sm p-1" style="height:fit-content;" onclick="updateLine(${line.id})">設定</button>
                    </div>
                    
                    <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:12px; margin-bottom:24px;">
                        <div style="background:var(--bg-tertiary); padding:16px 8px; border-radius:8px; text-align:center; display:flex; flex-direction:column; justify-content:center;">
                            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:4px; white-space:nowrap; overflow:hidden;">YouTube登録者</div>
                            <div style="font-weight:bold; font-size:1.6rem; color:var(--danger);">${channelSubs.toLocaleString()}</div>
                        </div>
                        <div style="background:var(--bg-tertiary); padding:16px 8px; border-radius:8px; text-align:center; border:1px solid var(--border-light); display:flex; flex-direction:column; justify-content:center;">
                            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:4px; white-space:nowrap; overflow:hidden;">LINE総友だち数</div>
                            <div style="font-weight:bold; font-size:1.6rem; color:var(--text-primary);">${(latestInfo.subs || 0).toLocaleString()}</div>
                        </div>
                        <div style="background:var(--bg-tertiary); padding:16px 8px; border-radius:8px; text-align:center; border:2px solid var(--success); display:flex; flex-direction:column; justify-content:center;">
                            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:4px; white-space:nowrap; overflow:hidden;">実質友だち数</div>
                            <div style="font-weight:bold; font-size:1.6rem; color:var(--success);">${(latestInfo.targetedReaches || 0).toLocaleString()}</div>
                        </div>
                         <div style="background:var(--bg-tertiary); padding:16px 8px; border-radius:8px; text-align:center; border:1px solid var(--border-light); display:flex; flex-direction:column; justify-content:center;">
                            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:4px; white-space:nowrap; overflow:hidden;">ブロック数</div>
                            <div style="font-weight:bold; font-size:1.6rem; color:var(--text-secondary);">${(latestInfo.blocks || 0).toLocaleString()}</div>
                        </div>
                    </div>

                    <h4 style="font-size:1rem; margin-bottom:12px; color:var(--text-primary);">友だち追加の推移</h4>
                    ${h.length > 0 ? `
                        <div style="height: 250px; width: 100%; position:relative;">
                            <canvas id="chart-l-${line.id}"></canvas>
                        </div>
                    ` : '<p style="color:var(--text-secondary); font-size:0.85rem;">データがありません。</p>'}
                </div>

                <!-- 右：UTAGEデータ分析 -->
                <div class="card">
                    <h3 style="font-size:1.1rem; margin-bottom:16px; display:flex; align-items:center; gap:8px;">
                        <i class="ph ph-chart-pie-slice"></i> 登録経路分析 (UTAGE連携)
                    </h3>
                    <div style="height: 250px; width: 100%; position:relative; margin-bottom:24px;">
                        <canvas id="chart-route-${line.id}"></canvas>
                    </div>
                    <div style="border-top:1px solid var(--border-light); padding-top:16px;">
                        ${mockRoutes.map(r => `
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; font-size:0.95rem; background:var(--bg-hover); padding:8px 12px; border-radius:4px;">
                                <span>${r.name}</span>
                                <strong style="color:var(--primary-dark); font-size:1.1rem;">${r.value.toLocaleString()}人</strong>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
        return html;
    }

    function getScriptFieldHtml(id, labelText) {
        return `
            <div class="form-group">
                <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:8px;">
                    <label style="margin-bottom:0;">${labelText}</label>
                    <div style="display:flex; gap:8px;">
                        <button class="btn-sm" style="border: 2px solid #dc3545; background: white; color: #dc3545; padding: 4px 20px; font-weight: bold; border-radius: 4px; cursor: pointer; transition: 0.2s;" onclick="expandScriptField(${id})">拡大</button>
                        <button class="btn-sm" style="border: 2px solid #dc3545; background: white; color: #dc3545; padding: 4px 20px; font-weight: bold; border-radius: 4px; cursor: pointer; transition: 0.2s;" onclick="copyScriptField(${id})">コピー</button>
                    </div>
                </div>
                <textarea id="s-field-${id}" class="script-input" oninput="updateScriptState(this)"></textarea>
            </div>
        `;
    }

    function renderScriptTab() {
        return `
            <div class="card" id="script-board" style="padding: 20px 24px; margin-bottom: 20px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom: 12px;">
                    <h3 style="font-size: 1.1rem; margin: 0; display:flex; align-items:center; gap:8px;"><i class="ph ph-kanban"></i> 台本の進捗（${videoTypeTab === 'short' ? 'ショート' : 'ロング'}）</h3>
                    <div id="script-status-chips" style="display:flex; gap:6px; flex-wrap:wrap;"></div>
                </div>
                <div id="script-status-list" style="max-height: 320px; overflow-y: auto; border: 1px solid var(--border-light); border-radius: 8px;"></div>
            </div>

            <div class="card" style="display: flex; flex-direction: column; padding: 24px; background: var(--bg-secondary);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; border-bottom: 1px solid var(--border-light); padding-bottom: 16px; margin-bottom: 24px;">
                    <div style="flex: 0 0 auto;">
                        <div style="display: flex; align-items: center; gap: 12px; flex-wrap: nowrap; white-space: nowrap;">
                            <h3 style="font-size: 1.2rem; margin: 0; white-space: nowrap;">YouTube台本作成ツール</h3>
                            <button class="btn-sm" style="background: #2b5585; color: white; border: none; padding: 4px 16px; border-radius: 4px; font-weight: bold; cursor: pointer; display: flex; align-items: center; gap: 4px; white-space: nowrap; flex: 0 0 auto;" onclick="copyAllScriptFields()">一括コピー</button>
                            <button class="btn-sm" style="background: #2b5585; color: white; border: none; padding: 4px 16px; border-radius: 4px; font-weight: bold; cursor: pointer; display: flex; align-items: center; gap: 4px; white-space: nowrap; flex: 0 0 auto;" onclick="expandAllScriptFields()">一括拡大</button>
                        </div>
                        <div id="script-total-chars" style="font-size: 0.85rem; color: var(--primary); font-weight: bold; margin-top: 4px;">合計文字数: 0 文字 (空白抜き)</div>
                    </div>
                    <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; justify-content: flex-end;">
                        <label for="script-status" style="font-size:0.8rem; font-weight:bold; color:var(--text-secondary); margin:0;">状態</label>
                        <select id="script-status" class="input-field" style="width: 130px; margin-bottom: 0; font-weight: bold; border-left-width: 6px;" onchange="changeCurrentScriptStatus(this.value)">
                            ${SCRIPT_STATUSES.map(st => `<option value="${st.value}">${st.value}</option>`).join('')}
                        </select>
                        <select id="script-history-select" class="input-field" style="width: 240px; margin-bottom: 0;" onchange="loadSelectedScript(this.value)">
                            <option value="">-- 保存済みを選択 --</option>
                        </select>
                        <button class="btn-sm" style="border: 2px solid #dc3545; background: white; color: #dc3545; padding: 4px 16px; border-radius: 4px; cursor: pointer; transition: 0.2s; font-weight: bold;" onclick="deleteCurrentScript()"><i class="ph ph-trash"></i> 削除</button>
                        <button class="btn-secondary btn-sm" onclick="newScript()"><i class="ph ph-file-plus"></i> 新規作成</button>
                        <button class="btn-primary btn-sm" onclick="saveScript()" title="⌘S（Windowsは Ctrl+S）でも保存できます"><i class="ph ph-floppy-disk"></i> 保存 <span style="font-size:0.7rem; opacity:0.85;">⌘S</span></button>
                    </div>
                </div>
                
                <input type="hidden" id="script-id">
                
                ${videoTypeTab === 'short' ? `
                    <div style="display: flex; flex-direction: column; gap: 20px; margin-top: 10px;">
                        ${getScriptFieldHtml(1, '動画タイトル')}
                        <div class="form-group" style="background: var(--bg-tertiary); padding: 16px; border-radius: 8px; border-left: 4px solid #888;">
                            <label style="margin-bottom: 8px; color: var(--text-secondary); display: flex; align-items: center; gap: 4px;"><i class="ph ph-note"></i> 【メモ用】※一括コピー対象外</label>
                            <textarea id="s-field-memo" class="script-input" oninput="updateScriptState(this)" style="background: var(--bg-color); min-height: 80px;" placeholder="自由にメモを書き込めます..."></textarea>
                        </div>
                        ${getScriptFieldHtml(3, '導入（OP）')}
                        ${getScriptFieldHtml(4, '動画内容')}
                    </div>
                ` : `
                    <div class="grid grid-2" style="gap: 20px;">
                        ${getScriptFieldHtml(1, '1. 動画タイトル')}
                        ${getScriptFieldHtml(2, '2. キーワード')}
                    </div>
                    
                    <div style="margin-top: 20px;">
                        <div class="form-group" style="background: var(--bg-tertiary); padding: 16px; border-radius: 8px; border-left: 4px solid #888;">
                            <label style="margin-bottom: 8px; color: var(--text-secondary); display: flex; align-items: center; gap: 4px;"><i class="ph ph-note"></i> 【メモ用】※一括コピー対象外</label>
                            <textarea id="s-field-memo" class="script-input" oninput="updateScriptState(this)" style="background: var(--bg-color); min-height: 80px;" placeholder="自由にメモを書き込めます..."></textarea>
                        </div>
                    </div>

                    <div style="display: flex; flex-direction: column; gap: 20px; margin-top: 10px;">
                        ${getScriptFieldHtml(3, '3. OP')}
                        ${getScriptFieldHtml(4, '4. 自己紹介（早く簡潔に）')}
                        ${getScriptFieldHtml(5, '5. 動画概要（端的に動画内容を提示）')}
                        ${getScriptFieldHtml(6, '6. タイトル回収（動画を見る理由を明確化）')}
                        
                        <div style="background: var(--bg-tertiary); padding: 16px; border-radius: 8px; border-left: 4px solid var(--primary);">
                            <h4 style="margin-bottom: 15px; display: flex; align-items: center; gap: 8px; color: var(--primary);">
                                <i class="ph ph-lightning"></i> PASTORフォーミュラ構築
                            </h4>
                            <div style="display: flex; flex-direction: column; gap: 20px;">
                                ${getScriptFieldHtml(8, '8. 悩みの代弁（視聴者に共感）')}
                                ${getScriptFieldHtml(9, '9. 悩みの言語化（具体例）')}
                                ${getScriptFieldHtml(10, '10. 実体験（過去の自分もあなたと同じ）')}
                                ${getScriptFieldHtml(11, '11. 問題の拡大（問題の重大さ）')}
                                ${getScriptFieldHtml(12, '12. 解決策（具体的な行動を提示）')}
                                ${getScriptFieldHtml(13, '13. 変革と証明（実績）')}
                                ${getScriptFieldHtml(14, '14. CTA（早く簡潔に）')}
                            </div>
                        </div>

                        ${getScriptFieldHtml(15, '15. 衝撃の結論（普通の結論×）')}
                        ${getScriptFieldHtml(16, '16. 根拠（理解しやすい例）')}
                        ${getScriptFieldHtml(17, '17. 具体例（気付き）')}
                        ${getScriptFieldHtml(18, '18. 再度結論の繰り返し')}
                        ${getScriptFieldHtml(19, '19. ED')}
                        ${getScriptFieldHtml(20, '20. プレゼント')}
                        ${getScriptFieldHtml(21, '21. CTA')}
                        ${getScriptFieldHtml(22, '22. エンディング挨拶')}
                    </div>
                `}
            </div>

            <!-- Script Expand Modal -->
            <div class="modal-overlay" id="script-expand-modal">
                <div class="modal-content" style="max-width: 90vw; height: 90vh; display: flex; flex-direction: column; padding: 0;">
                    <div class="modal-header" style="padding: 16px 24px; border-bottom: 1px solid var(--border-light);">
                        <h3 class="modal-title" id="expanded-script-title" style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">台本 拡大表示</h3>
                        <div id="expand-nav" style="display:flex; align-items:center; gap:8px; margin:0 16px; flex:0 0 auto;">
                            <button type="button" id="expand-prev" onclick="expandScriptStep(-1)" style="border:2px solid #2b5585; background:#fff; color:#2b5585; font-weight:bold; font-size:1rem; padding:6px 18px; border-radius:6px; cursor:pointer;" title="前のボックス（←キー）">⬅️ 前へ</button>
                            <button type="button" id="expand-next" onclick="expandScriptStep(1)" style="border:2px solid #2b5585; background:#fff; color:#2b5585; font-weight:bold; font-size:1rem; padding:6px 18px; border-radius:6px; cursor:pointer;" title="次のボックス（→キー）">次へ ➡️</button>
                        </div>
                        <button class="modal-close" onclick="document.getElementById('script-expand-modal').classList.remove('active')"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="modal-body" style="flex: 1; overflow-y: auto; padding: 40px; background: #fff; font-size: 2.5rem; line-height: 1.8; white-space: pre-wrap; font-weight: bold; color: #111;" id="expanded-script-content">
                    </div>
                </div>
            </div>
        `;
    }

    App.mount(getHtml(), async () => {
        // --- YouTube Script Editor Logic ---
        let allScripts = await Store.getYTScripts();

        const updateHistoryDropdown = (selectedId = "") => {
            const select = document.getElementById('script-history-select');
            if(!select) return;
            const filteredScripts = allScripts.filter(s => (s.videoType || 'long') === videoTypeTab);
            select.innerHTML = '<option value="">-- 保存済みを選択 --</option>' + 
                filteredScripts.map(s => `<option value="${s.id}" ${s.id == selectedId ? 'selected':''}>【${scriptStatusOf(s)}】${escHtml(s.title || '(無題)')}</option>`).join('');
            renderScriptBoard();
        };

        // --- 台本の進捗ボード(状態ごとの件数と一覧) ---
        const paintStatusSelect = (el, value) => {
            if (!el) return;
            const d = scriptStatusDef(value);
            el.value = d.value;
            el.style.color = d.color; el.style.background = d.bg; el.style.borderColor = d.border;
        };

        // 画面をスクロールしているのは #page-content。再描画で高さが変わっても、見ている位置を動かさない
        const withScrollKept = (fn) => {
            const pc = document.getElementById('page-content');
            const top = pc ? pc.scrollTop : 0;
            try { fn(); } finally { if (pc && pc.scrollTop !== top) pc.scrollTop = top; }
        };
        // 内容が同じなら書き換えない(入力中に上の一覧が作り直されて画面が動くのを防ぐ)
        const setHtmlIfChanged = (el, html) => {
            if (el.dataset.lastHtml === html) return;
            const inner = el.scrollTop;
            el.innerHTML = html;
            el.dataset.lastHtml = html;
            if (inner) el.scrollTop = inner;
        };

        const renderScriptBoard = () => {
            const chips = document.getElementById('script-status-chips');
            const list = document.getElementById('script-status-list');
            if (!chips || !list) return;
            const mine = allScripts.filter(s => (s.videoType || 'long') === videoTypeTab);
            const filter = window.ytScriptStatusFilter || 'all';
            const currentId = document.getElementById('script-id')?.value || '';

            const chip = (value, label, count, d) => {
                const on = filter === value;
                const color = d ? d.color : 'var(--text-primary)';
                return `<button type="button" onclick="setScriptStatusFilter('${value}')" style="cursor:pointer; padding:5px 12px; border-radius:999px; font-size:0.8rem; font-weight:bold; border:2px solid ${on ? (d ? d.border : 'var(--primary)') : 'var(--border-light)'}; background:${on ? (d ? d.bg : 'var(--bg-tertiary)') : 'white'}; color:${color}; display:inline-flex; align-items:center; gap:4px;">${d ? `<i class="ph ${d.icon}"></i>` : ''}${label} <span style="background:${d ? d.border : '#868E96'}; color:white; border-radius:999px; padding:0 7px; font-size:0.75rem;">${count}</span></button>`;
            };
            setHtmlIfChanged(chips, chip('all', 'すべて', mine.length, null) +
                SCRIPT_STATUSES.map(d => chip(d.value, d.value, mine.filter(s => scriptStatusOf(s) === d.value).length, d)).join(''));

            // 並び順は「新規作成した順」(新しい台本が上)で固定。開いたり状態を変えたりしても位置は動かない
            const rows = mine
                .filter(s => filter === 'all' || scriptStatusOf(s) === filter)
                .sort((a, b) => Number(b.id) - Number(a.id));
            if (!rows.length) {
                setHtmlIfChanged(list, `<div style="padding:20px; text-align:center; color:var(--text-secondary); font-size:0.9rem;">${mine.length ? 'この状態の台本はありません' : 'まだ台本がありません'}</div>`);
                return;
            }
            setHtmlIfChanged(list, rows.map(s => {
                const st = scriptStatusOf(s); const d = scriptStatusDef(st);
                const isCurrent = String(s.id) === String(currentId);
                const created = Number(s.id) > 1e12 ? new Date(Number(s.id)) : null;   // 台本のIDは作成時刻
                const date = created ? created.toLocaleDateString('ja-JP') : '-';
                return `<div style="display:flex; align-items:center; gap:10px; padding:8px 12px; border-bottom:1px solid var(--border-light); background:${isCurrent ? 'var(--bg-tertiary)' : 'white'}; border-left:5px solid ${d.border};">
                    <a href="#" onclick="openScriptFromBoard(${s.id}); return false;" style="flex:1; min-width:0; font-weight:${isCurrent ? 'bold' : '600'}; color:var(--text-primary); text-decoration:none; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escHtml(s.title || '(無題)')}">${isCurrent ? '<i class="ph ph-caret-right"></i> ' : ''}${escHtml(s.title || '(無題)')}</a>
                    <span style="font-size:0.75rem; color:var(--text-secondary); white-space:nowrap; flex:0 0 auto;">作成 ${date}</span>
                    <select onchange="changeScriptStatusFromBoard(${s.id}, this.value)" style="width:auto; flex:0 0 auto; margin:0; font-size:0.8rem; font-weight:bold; padding:3px 6px; border-radius:6px; border:2px solid ${d.border}; background:${d.bg}; color:${d.color}; cursor:pointer;">
                        ${SCRIPT_STATUSES.map(x => `<option value="${x.value}" ${x.value === st ? 'selected' : ''}>${x.value}</option>`).join('')}
                    </select>
                </div>`;
            }).join(''));
        };

        window.setScriptStatusFilter = (value) => {
            window.ytScriptStatusFilter = value;
            renderScriptBoard();
        };

        window.openScriptFromBoard = (id) => {
            window.loadSelectedScript(id);
            const selectEl = document.getElementById('script-history-select');
            if (selectEl) selectEl.value = id;
        };

        // 一覧のプルダウンで状態を変える(開いていない台本も変えられる)
        window.changeScriptStatusFromBoard = async (id, status) => {
            const s = allScripts.find(x => x.id == id);
            if (!s) return;
            const { id: _omit, ...rest } = s;
            const data = { ...rest, status };
            await Store.updateYTScript(id, data);
            s.status = status;
            if (String(document.getElementById('script-id')?.value) === String(id)) {
                paintStatusSelect(document.getElementById('script-status'), status);
            }
            updateHistoryDropdown(document.getElementById('script-id')?.value || '');
        };

        // 編集中の台本の状態を変える
        window.changeCurrentScriptStatus = async (status) => {
            paintStatusSelect(document.getElementById('script-status'), status);
            const id = document.getElementById('script-id').value;
            if (!id) return;   // まだ保存していない台本は、本文を入力して保存されるときに一緒に保存される
            clearTimeout(autoSaveTimer);
            await window.saveScript(false);
            updateHistoryDropdown(id);
        };

        window.copyScriptField = (id) => {
            const el = document.getElementById(`s-field-${id}`);
            if(!el || !el.value) return;
            navigator.clipboard.writeText(el.value).then(() => {
                alert('コピーしました！');
            }).catch(err => {
                console.error('コピーに失敗しました', err);
                alert('コピーに失敗しました');
            });
        };

        window.copyAllScriptFields = () => {
            let fullText = '';
            for(let i=1; i<=22; i++) {
                const el = document.getElementById(`s-field-${i}`);
                if(!el) continue;
                const val = el.value.trim();
                if(!val) continue;
                
                // 対応するラベルのテキストを取得
                const labelEl = el.closest('.form-group')?.querySelector('label');
                const labelText = labelEl ? labelEl.textContent : `項目 ${i}`;
                
                fullText += `【${labelText}】\n${val}\n\n`;
            }
            
            if(!fullText.trim()) {
                alert('コピーする内容がありません。');
                return;
            }

            navigator.clipboard.writeText(fullText.trim()).then(() => {
                alert('すべての内容を一括コピーしました！');
            }).catch(err => {
                console.error('コピーに失敗しました', err);
                alert('コピーに失敗しました');
            });
        };

        // ---- 拡大表示(1ボックス / 前後移動 / 一括) ----
        // 画面に並んでいる順(上から下)のボックス一覧
        const getScriptBoxes = () => Array.from(document.querySelectorAll('textarea[id^="s-field-"]'));
        const boxLabelOf = (el) => {
            const lab = el.closest('.form-group')?.querySelector('label');
            let t = lab ? lab.textContent.replace(/\s+/g, ' ').trim() : '';
            return t.replace('※一括コピー対象外', '').replace(/[【】]/g, '').trim() || '項目';
        };
        let expandedBoxId = null;   // 今拡大している textarea の id。一括拡大中は null
        const setNavVisible = (on) => {
            const nav = document.getElementById('expand-nav');
            if (nav) nav.style.display = on ? 'flex' : 'none';
        };
        const showExpandModal = () => {
            const modal = document.getElementById('script-expand-modal');
            if (!modal) return null;
            // position: fixed が画面全体を覆うよう、body 直下に置く
            if (modal.parentNode !== document.body) document.body.appendChild(modal);
            modal.classList.add('active');
            return modal;
        };
        const renderExpandedBox = () => {
            const boxes = getScriptBoxes();
            const idx = boxes.findIndex(b => b.id === expandedBoxId);
            const el = boxes[idx];
            if (!el) return;
            document.getElementById('expanded-script-title').textContent = `台本 拡大表示　${boxLabelOf(el)}　(${idx + 1}/${boxes.length})`;
            const body = document.getElementById('expanded-script-content');
            body.textContent = el.value || '(内容がありません)';
            body.scrollTop = 0;
            const prev = document.getElementById('expand-prev'), next = document.getElementById('expand-next');
            if (prev) { prev.disabled = idx <= 0; prev.style.opacity = prev.disabled ? '0.35' : '1'; prev.style.cursor = prev.disabled ? 'not-allowed' : 'pointer'; }
            if (next) { next.disabled = idx >= boxes.length - 1; next.style.opacity = next.disabled ? '0.35' : '1'; next.style.cursor = next.disabled ? 'not-allowed' : 'pointer'; }
        };

        window.expandScriptField = (id) => {
            const el = document.getElementById(`s-field-${id}`);
            if(!el) return;
            if (!showExpandModal()) return;
            expandedBoxId = el.id;
            setNavVisible(true);
            renderExpandedBox();
        };

        // 前(-1) / 次(+1) のボックスへ
        window.expandScriptStep = (dir) => {
            if (!expandedBoxId) return;
            const boxes = getScriptBoxes();
            const idx = boxes.findIndex(b => b.id === expandedBoxId);
            const to = idx + dir;
            if (idx < 0 || to < 0 || to >= boxes.length) return;
            expandedBoxId = boxes[to].id;
            renderExpandedBox();
        };

        // 一括拡大: 一括コピーと同じ内容(メモは対象外)を、見出し付きで大きく表示
        window.expandAllScriptFields = () => {
            let fullText = '';
            for (let i = 1; i <= 22; i++) {
                const el = document.getElementById(`s-field-${i}`);
                if (!el) continue;
                const val = el.value.trim();
                if (!val) continue;
                const labelEl = el.closest('.form-group')?.querySelector('label');
                const labelText = labelEl ? labelEl.textContent : `項目 ${i}`;
                fullText += `【${labelText}】\n${val}\n\n`;
            }
            if (!fullText.trim()) {
                alert('拡大する内容がありません。');
                return;
            }
            if (!showExpandModal()) return;
            expandedBoxId = null;
            setNavVisible(false);
            document.getElementById('expanded-script-title').textContent = '台本 一括拡大表示';
            const body = document.getElementById('expanded-script-content');
            body.textContent = fullText.trim();
            body.scrollTop = 0;
        };

        // 拡大表示中は ←/→ で前後のボックス、Esc で閉じる
        if (window._ytExpandKeyHandler) document.removeEventListener('keydown', window._ytExpandKeyHandler);
        window._ytExpandKeyHandler = (e) => {
            const modal = document.getElementById('script-expand-modal');
            if (!modal || !modal.classList.contains('active')) return;
            if (e.key === 'ArrowLeft') { e.preventDefault(); window.expandScriptStep(-1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); window.expandScriptStep(1); }
            else if (e.key === 'Escape') { modal.classList.remove('active'); }
        };
        document.addEventListener('keydown', window._ytExpandKeyHandler);

        // --- (Initialization logic moved to the bottom) ---

        window.newScript = () => {
            document.getElementById('script-id').value = '';
            for(let i=1; i<=22; i++) {
                const el = document.getElementById(`s-field-${i}`);
                if(el) {
                    el.value = '';
                    el.style.height = 'auto'; // Reset size
                }
            }
            const memoEl = document.getElementById('s-field-memo');
            if(memoEl) {
                memoEl.value = '';
                memoEl.style.height = 'auto';
            }
            paintStatusSelect(document.getElementById('script-status'), '作成中');
            updateScriptState();
            renderScriptBoard();
        };

        window.saveScript = async (showAlert = true, refreshList = false) => {
            let id = document.getElementById('script-id').value;
            const title = document.getElementById('s-field-1').value || '無題の台本';
            

            
            const fields = {};
            for(let i=1; i<=22; i++) {
                const el = document.getElementById(`s-field-${i}`);
                if (el) fields[`f${i}`] = el.value;
            }
            const memoEl = document.getElementById('s-field-memo');
            if (memoEl) fields['memo'] = memoEl.value;

            const status = document.getElementById('script-status')?.value || '作成中';
            const data = { title, fields, updatedAt: new Date().toISOString(), videoType: videoTypeTab, status };

            let isNew = !id;

            if(id) {
                await Store.updateYTScript(id, data);
            } else {
                id = await Store.addYTScript(data);
                document.getElementById('script-id').value = id;
            }
            
            // 入力中（自動保存）にリストを再描画するとフォーカスが飛ぶ場合があるため、
            // 手動保存時か、新規作成した直後のみリストを更新する
            if (showAlert || isNew || refreshList) {
                allScripts = await Store.getYTScripts();
                withScrollKept(() => updateHistoryDropdown(id));
            } else {
                // 自動保存:一覧だけ手元で更新する(入力欄のフォーカスは動かさない)
                const local = allScripts.find(x => x.id == id);
                if (local) Object.assign(local, data);
                withScrollKept(() => renderScriptBoard());
            }
            
            if (showAlert) {
                alert('保存しました');
            }
        };

        window.deleteCurrentScript = async () => {
            const id = document.getElementById('script-id').value;
            if(!id) {
                alert('削除する台本が選択されていません。');
                return;
            }
            if(!confirm('本当にこの台本を削除してもよろしいですか？')) return;
            
            await Store.deleteYTScript(id);
            alert('台本を削除しました。');
            
            allScripts = await Store.getYTScripts();
            updateHistoryDropdown();
            if(allScripts.length > 0) {
                loadSelectedScript(allScripts[0].id);
            } else {
                newScript();
            }
        };

        window.loadSelectedScript = (id) => {
            if(!id) return;
            const s = allScripts.find(x => x.id == id);
            if(!s) return;

            document.getElementById('script-id').value = s.id;
            paintStatusSelect(document.getElementById('script-status'), scriptStatusOf(s));
            renderScriptBoard();
            
            // Wait for DOM to be ready before updating values
            setTimeout(() => {
              withScrollKept(() => {
                for(let i=1; i<=22; i++) {
                    const el = document.getElementById(`s-field-${i}`);
                    if(el && s.fields) {
                        el.value = s.fields[`f${i}`] || '';
                        autoResizeTextarea(el);
                    }
                }
                const memoEl = document.getElementById('s-field-memo');
                if (memoEl && s.fields) {
                    memoEl.value = s.fields['memo'] || '';
                    autoResizeTextarea(memoEl);
                }
              });
                updateScriptState();
            }, 50);
        };

        let autoSaveTimer = null;

        window.updateScriptState = (targetElement) => {
            countTotalChars();
            if(targetElement) {
                autoResizeTextarea(targetElement);
                keepCaretVisible(targetElement);
            }
            
            // 自動保存（入力が止まってから1.5秒後に保存）
            clearTimeout(autoSaveTimer);
            autoSaveTimer = setTimeout(() => {
                window.saveScript(false);
            }, 1500);
        };

        const countTotalChars = () => {
            let total = 0;
            // タイトルとキーワード(1, 2)はカウントから除外するため i=3 からスタート
            for(let i=3; i<=22; i++) {
                const el = document.getElementById(`s-field-${i}`);
                if (el) {
                    const val = el.value || '';
                    total += val.replace(/\s+/g, '').length;
                }
            }
            const text = `合計文字数: ${total.toLocaleString()} 文字 (空白抜き)`;
            const countDisplay = document.getElementById('script-total-chars');
            if(countDisplay) countDisplay.textContent = text;
            const floatDisplay = document.getElementById('script-float-count');
            if(floatDisplay) floatDisplay.textContent = text;
        };

        // 高さの計算は画面外の見えない textarea で行う。
        // 本物の textarea を一度 height:auto に潰すと、ページ全体の高さが一瞬縮んで
        // スクロール位置が動いてしまう(= Enter で画面が飛ぶ原因)ため、本物は触らない。
        let _measureBox = null;
        const MEASURE_PROPS = ['boxSizing','fontFamily','fontSize','fontWeight','fontStyle','fontStretch','fontVariant','fontKerning','fontFeatureSettings',
            'lineHeight','letterSpacing','wordSpacing','textIndent','textTransform','textRendering','whiteSpace','wordBreak','overflowWrap','lineBreak','tabSize',
            'paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderTopStyle','borderRightStyle','borderBottomStyle','borderLeftStyle','direction','writingMode'];
        const measureTextarea = (el, text) => {
            const w = el.getBoundingClientRect().width;
            if (!w || !el.parentNode) return null;     // 非表示のときは測れない
            if (!_measureBox) {
                _measureBox = document.createElement('textarea');
                _measureBox.setAttribute('aria-hidden', 'true');
                _measureBox.tabIndex = -1;
            }
            const m = _measureBox;
            // 本物と同じ親の中に置く(親の文字サイズ・CSSの当たり方を同じにするため)
            if (m.parentNode !== el.parentNode) el.parentNode.appendChild(m);
            const cs = getComputedStyle(el);
            MEASURE_PROPS.forEach(k => { m.style[k] = cs[k]; });
            m.style.transition = 'none'; m.style.animation = 'none';   // 共通CSSの transition で寸法が途中の値になるのを防ぐ
            m.style.position = 'fixed'; m.style.left = '-99999px'; m.style.top = '0';
            m.style.visibility = 'hidden'; m.style.pointerEvents = 'none';
            m.style.height = '0px'; m.style.minHeight = '0px'; m.style.maxHeight = 'none';
            m.style.overflow = 'hidden'; m.style.width = w + 'px'; m.style.margin = '0';
            m.value = text;
            return {
                scrollH: Math.ceil(m.scrollHeight),
                border: (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0),
                borderTop: parseFloat(cs.borderTopWidth) || 0,
                padBottom: parseFloat(cs.paddingBottom) || 0,
                lineH: parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 15) * 1.6,
            };
        };
        const measureTextareaHeight = (el) => {
            const r = measureTextarea(el, el.value);
            return r ? r.scrollH + r.border : null;
        };

        // 文字を打っている間、カーソルの行が画面から外れそうなときだけ、必要な分だけスクロールする
        // (ボックスを広げたあとはブラウザ任せだとカーソルが画面の外に出たままになるため)
        const keepCaretVisible = (el) => {
            const pc = document.getElementById('page-content');
            if (!pc || document.activeElement !== el) return;
            const pos = el.selectionStart;
            if (pos == null) return;
            const r = measureTextarea(el, el.value.slice(0, pos) + '\u200b');
            if (!r) return;
            const rect = el.getBoundingClientRect();
            const caretBottom = rect.top + r.borderTop + (r.scrollH - r.padBottom);
            const caretTop = caretBottom - r.lineH;
            const pr = pc.getBoundingClientRect();
            const bandTop = pr.top + 56;        // 左上の文字数表示にかぶらない位置
            const bandBottom = pr.bottom - 90;  // 下に少し余白を残す
            if (caretBottom > bandBottom) pc.scrollTop += caretBottom - bandBottom;
            else if (caretTop < bandTop) pc.scrollTop -= bandTop - caretTop;
        };

        const autoResizeTextarea = (el) => {
            if(!el) return;
            const pc = document.getElementById('page-content');
            const scrollTop = pc ? pc.scrollTop : 0;   // 本当にスクロールしている要素の位置を記憶
            const h = measureTextareaHeight(el);
            if (h === null) return;
            el.style.overflowY = 'hidden';              // 内側スクロールバーが出入りして折り返しが変わるのを防ぐ
            // 共通CSSの「transition: all」だと高さがじわじわ動き、広がり途中の値で文字が揺れたり余白が出たりするため、高さは即時に変える
            if (!el.dataset.noHeightAnim) { el.style.transition = 'border-color 0.15s ease, box-shadow 0.15s ease'; el.dataset.noHeightAnim = '1'; }
            const cur = parseFloat(el.style.height) || 0;
            if (Math.abs(cur - h) >= 1) {
                el.style.height = h + 'px';
                // 入力中の箱以外が伸び縮みしたときは、見ている位置を動かさない
                if (pc && pc.scrollTop !== scrollTop && document.activeElement !== el) pc.scrollTop = scrollTop;
            }
        };

        // 画面の幅が変わったら、折り返しが変わるので全ボックスの高さを測り直す
        const refitAllBoxes = () => {
            if (!document.getElementById('script-board')) return;
            withScrollKept(() => getScriptBoxes().forEach(autoResizeTextarea));
        };
        let _refitTimer = null;
        if (window._ytRefitHandler) window.removeEventListener('resize', window._ytRefitHandler);
        window._ytRefitHandler = () => { clearTimeout(_refitTimer); _refitTimer = setTimeout(refitAllBoxes, 150); };
        window.addEventListener('resize', window._ytRefitHandler);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { clearTimeout(_refitTimer); _refitTimer = setTimeout(refitAllBoxes, 50); });

        // 箱の横幅が変わったら(スクロールバーの出入り・画面幅の変更など)、折り返しが変わるので高さを測り直す
        const setupWidthWatch = () => {
            if (window._ytBoxObserver) window._ytBoxObserver.disconnect();
            if (!window.ResizeObserver) return;
            const lastW = new WeakMap();
            const ro = new ResizeObserver((entries) => {
                requestAnimationFrame(() => {
                    withScrollKept(() => {
                        entries.forEach(en => {
                            const w = Math.round(en.contentRect.width);
                            if (lastW.get(en.target) !== w) { lastW.set(en.target, w); autoResizeTextarea(en.target); }
                        });
                    });
                });
            });
            window._ytBoxObserver = ro;
            getScriptBoxes().forEach(el => ro.observe(el));
        };

        // ---- ① 文字数をいつでも画面左上に表示 ----
        const setupFloatingCount = () => {
            if (window._ytFloatCountCleanup) window._ytFloatCountCleanup();
            if (!document.getElementById('script-board')) return;
            const box = document.createElement('div');
            box.id = 'script-float-count';
            box.style.cssText = 'position:fixed; z-index:40; background:#fff; color:var(--primary); border:2px solid var(--primary); border-radius:999px; padding:4px 14px; font-size:0.9rem; font-weight:bold; box-shadow:0 2px 8px rgba(0,0,0,0.15); pointer-events:none; white-space:nowrap;';
            document.body.appendChild(box);
            const pc = document.getElementById('page-content');
            const place = () => {
                if (!pc) return;
                const r = pc.getBoundingClientRect();
                box.style.top = (r.top + 6) + 'px';
                box.style.left = (r.left + 12) + 'px';
            };
            place();
            window.addEventListener('resize', place);
            // 台本の画面から離れたら消す
            const obs = new MutationObserver(() => { if (!document.getElementById('script-board')) cleanup(); });
            if (pc) obs.observe(pc, { childList: true });
            function cleanup() {
                obs.disconnect();
                window.removeEventListener('resize', place);
                box.remove();
                window._ytFloatCountCleanup = null;
            }
            window._ytFloatCountCleanup = cleanup;
            countTotalChars();
        };

        // ---- ② Command+S(Windowsは Ctrl+S)で保存 ----
        const showSaveToast = (msg, ok = true) => {
            document.getElementById('yt-save-toast')?.remove();
            const t = document.createElement('div');
            t.id = 'yt-save-toast';
            t.textContent = msg;
            t.style.cssText = `position:fixed; left:50%; bottom:40px; transform:translateX(-50%); z-index:10000; padding:12px 28px; border-radius:8px; color:#fff; font-weight:bold; font-size:1rem; background:${ok ? '#2B8A3E' : '#C92A2A'}; box-shadow:0 4px 16px rgba(0,0,0,0.25); pointer-events:none;`;
            document.body.appendChild(t);
            setTimeout(() => t.remove(), 1800);
        };
        if (window._ytSaveKeyHandler) document.removeEventListener('keydown', window._ytSaveKeyHandler);
        window._ytSaveKeyHandler = async (e) => {
            if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
            if ((e.key || '').toLowerCase() !== 's') return;
            // 台本の画面を開いていないときは、ブラウザ本来の動作(ページ保存)に任せる
            if (!document.getElementById('script-id') || !document.getElementById('s-field-1')) return;
            e.preventDefault();
            clearTimeout(autoSaveTimer);   // 保存済みの内容を、直後の自動保存が重ねて保存しないように
            try {
                await window.saveScript(false, true);
                showSaveToast('保存しました（⌘S）');
            } catch (err) {
                console.error('保存に失敗しました', err);
                showSaveToast('保存に失敗しました', false);
            }
        };
        document.addEventListener('keydown', window._ytSaveKeyHandler);

        // Initialize display
        if (activeTab === 'script') {
            setupFloatingCount();
            setupWidthWatch();
            updateHistoryDropdown(targetScriptId);
            const filteredScripts = allScripts.filter(s => (s.videoType || 'long') === videoTypeTab);
            // targetScriptIdが指定されていればそれを優先ロード、なければ従来通り最初の台本
            if (targetScriptId) {
                window.loadSelectedScript(targetScriptId);
                const selectEl = document.getElementById('script-history-select');
                if (selectEl) selectEl.value = targetScriptId;
            } else if (filteredScripts.length > 0) {
                window.loadSelectedScript(filteredScripts[0].id);
                const selectEl = document.getElementById('script-history-select');
                if (selectEl) selectEl.value = filteredScripts[0].id;
            } else {
                window.newScript();
            }
        }

        // Setup Charts for Videos
        if (activeTab === 'video') {
            videos.forEach(v => {
                const h = v.history || [];
                if (h.length <= 1) return;
                
                const ctx = document.getElementById(`chart-v-${v.id}`);
                if (!ctx) return;
                
                const labels = h.map(x => x.date);
                const dataImps = h.map(x => x.imps);
                const dataCtr = h.map(x => x.ctr);

                new Chart(ctx, {
                    type: 'line',
                    data: {
                        labels,
                        datasets: [
                            {
                                label: 'インプレッション',
                                data: dataImps,
                                yAxisID: 'y',
                                borderColor: '#0d6efd',
                                backgroundColor: 'transparent',
                                pointRadius: 2,
                                borderWidth: 2
                            },
                            {
                                label: 'CTR(%)',
                                data: dataCtr,
                                yAxisID: 'y1',
                                borderColor: '#198754',
                                backgroundColor: 'transparent',
                                pointRadius: 2,
                                borderWidth: 2
                            }
                        ]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        interaction: { mode: 'index', intersect: false },
                        scales: {
                            x: { display: false },
                            y: { type: 'linear', display: true, position: 'left', grid: { display:false } },
                            y1: { type: 'linear', display: true, position: 'right', grid:{ display:false } }
                        },
                        plugins: { legend: { display: false } }
                    }
                });
            });
        } 
        else if (activeTab === 'line' && selectedLineId) {
            const line = lines.find(x => x.id == selectedLineId);
            if (line) {
                const h = line.history || [];
                if (h.length > 0) {
                    const ctx = document.getElementById(`chart-l-${line.id}`);
                    if (ctx) {
                        const labels = h.map(x => x.date);
                        const dataSubs = h.map(x => x.subs);

                        new Chart(ctx, {
                            type: 'line',
                            data: {
                                labels,
                                datasets: [
                                    {
                                        label: 'LINE友だち数',
                                        data: dataSubs,
                                        borderColor: '#198754',
                                        backgroundColor: 'rgba(25,135,84,0.1)',
                                        fill: true,
                                        tension: 0.2
                                    }
                                ]
                            },
                            options: {
                                responsive: true,
                                maintainAspectRatio: false,
                                plugins: { legend: { display: false } },
                                scales: { y: { beginAtZero: false } }
                            }
                        });
                    }

                    // 登録経路分析 (ドーナツグラフ)
                    const ctxRoute = document.getElementById(`chart-route-${line.id}`);
                    if (ctxRoute) {
                        const latestSubs = h[h.length - 1].subs;
                        new Chart(ctxRoute, {
                            type: 'doughnut',
                            data: {
                                labels: ['YouTube動画 概要覧', 'YouTubeショート', 'その他 / 不明'],
                                datasets: [{
                                    data: [Math.floor(latestSubs * 0.6), Math.floor(latestSubs * 0.25), latestSubs - Math.floor(latestSubs * 0.6) - Math.floor(latestSubs * 0.25)],
                                    backgroundColor: ['#1c7ed6', '#f59f00', '#ced4da'],
                                    borderWidth: 0
                                }]
                            },
                            options: {
                                responsive: true,
                                maintainAspectRatio: false,
                                cutout: '70%',
                                plugins: {
                                    legend: { position: 'bottom' }
                                }
                            }
                        });
                    }
                }
                
                // --- 全自動リアルタイム同期処理 ---
                // まだ今日のデータが取得されていない、または強制更新フラグがあれば裏側でこっそりAPIを叩いて画面を更新する
                const isSyncing = document.body.getAttribute('data-line-syncing') === 'true';
                if (!isSyncing) {
                    document.body.setAttribute('data-line-syncing', 'true');
                    fetch('/api/line').then(res => res.json()).then(async data => {
                        if(data.followers !== undefined) {
                            const dateRaw = data.date; 
                            const formattedDate = `${dateRaw.slice(0,4)}-${dateRaw.slice(4,6)}-${dateRaw.slice(6,8)}`;
                            
                            // 更新の必要がある場合のみ（最新じゃなければ）上書きして再描画
                            const prevLatest = h[h.length - 1];
                            if (!prevLatest || prevLatest.date !== formattedDate || prevLatest.subs !== data.followers || prevLatest.blocks !== data.blocks) {
                                let newH = h.filter(x => x.date !== formattedDate);
                                newH.push({ date: formattedDate, subs: data.followers, blocks: data.blocks });
                                newH.sort((a,b) => new Date(a.date) - new Date(b.date));
                                await Store.updateYTLine(line.id, { ...line, history: newH });
                                document.body.removeAttribute('data-line-syncing');
                                App.navigate('youtube'); // 再レンダリングして数値を最新にする
                            } else {
                                document.body.removeAttribute('data-line-syncing');
                            }
                        } else {
                            document.body.removeAttribute('data-line-syncing');
                        }
                    }).catch(e => {
                        console.error('Auto sync error:', e);
                        document.body.removeAttribute('data-line-syncing');
                    });
                }
            }
        }


        window.editChannel = (id) => {
            const c = channels.find(x => x.id == id);
            if (!c) return;
            document.getElementById('c-id').value = c.id;
            document.getElementById('c-name').value = c.name;
            document.getElementById('c-subs').value = c.subs;
            document.getElementById('c-url').value = c.url;
            document.getElementById('c-email').value = c.email;
            document.getElementById('c-pass').value = c.pass;
            document.getElementById('yt-channel-modal').classList.add('active');
        };

        const formCh = document.getElementById('yt-add-channel-form');
        if(formCh) formCh.addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('c-id').value;
            const data = {
                name: document.getElementById('c-name').value,
                subs: parseInt(document.getElementById('c-subs').value),
                url: document.getElementById('c-url').value,
                email: document.getElementById('c-email').value,
                pass: document.getElementById('c-pass').value
            };
            
            if(id) await Store.updateYTChannel(id, data);
            else {
                await Store.addYTChannel(data);
                // Trigger sync immediately if url provided and API key exists
                if (apiKey) {
                    alert('チャンネル追加後、動画の自動取得を開始します。完了までお待ちください...');
                    // Just wait a tiny bit to ensure it's written
                    const updatedChannels = await Store.getYTChannels();
                    const newC = updatedChannels.find(x => x.name === data.name);
                    if (newC) await window.syncChannelVideos(newC.id, true);
                }
            }
            
            App.navigate('youtube');
        });

        window.syncAllChannels = async () => {
            if(!apiKey) { alert('APIキーが設定されていません。リサーチ機能から設定してください。'); return; }
            if(!confirm('登録されているすべてのチャンネルの最新動画と再生数を全自動で更新しますか？\n(少し時間がかかる場合があります)')) return;
            
            for(const ch of channels) {
                await window.syncChannelVideos(ch.id, true);
            }
            alert('すべてのチャンネルの一括更新が完了しました！');
            App.navigate('youtube');
        };

        window.syncChannelVideos = async (id, isSilent = false) => {
            if(!apiKey) { if(!isSilent) alert('API Keyが未設定です。'); return; }
            const c = channels.find(x => x.id == id) || (isSilent ? (await Store.getYTChannels()).find(x=>x.id==id) : null);
            if(!c) return;
            
            let handle = '';
            if(c.url.includes('@')) handle = '@' + c.url.split('@')[1].split('/')[0].split('?')[0];
            else if(c.url.includes('channel/')) handle = c.url.split('channel/')[1].split('?')[0];

            if(!handle) { if(!isSilent) alert('URLが不正です。API取得をスキップします。'); return; }

            try {
                let channelId = handle; // If it's starting with UC, it's already a channel ID
                if(handle.startsWith('@')) {
                    const searchRes = await fetch(`https://youtube.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${encodeURIComponent(handle)}&key=${apiKey}`);
                    const searchData = await searchRes.json();
                    if(!searchData.items || searchData.items.length === 0) throw new Error('見つかりません');
                    channelId = searchData.items[0].id.channelId;
                }

                // 2. Get uploads playlist
                const channelRes = await fetch(`https://youtube.googleapis.com/youtube/v3/channels?part=contentDetails,statistics&id=${channelId}&key=${apiKey}`);
                const channelData = await channelRes.json();
                if(!channelData.items) return;
                const uploadsPl = channelData.items[0].contentDetails.relatedPlaylists.uploads;

                await Store.updateYTChannel(c.id, { ...c, subs: parseInt(channelData.items[0].statistics.subscriberCount) });

                // 3. Fetch up to 200 videos (pagination)
                let pageToken = '';
                let allItems = [];
                do {
                    const plRes = await fetch(`https://youtube.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${uploadsPl}&key=${apiKey}${pageToken ? '&pageToken='+pageToken : ''}`);
                    const plData = await plRes.json();
                    if(plData.items) allItems.push(...plData.items);
                    pageToken = plData.nextPageToken;
                } while(pageToken && allItems.length < 200);

                if(allItems.length === 0) return;

                // Chunk video IDs by 50 for stats request
                const chunks = [];
                for(let i=0; i<allItems.length; i+=50) chunks.push(allItems.slice(i, i+50));
                
                const vidStats = {};
                for(const chunk of chunks) {
                    const vIds = chunk.map(item => item.snippet.resourceId.videoId).join(',');
                    const vidRes = await fetch(`https://youtube.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${vIds}&key=${apiKey}`);
                    const vidData = await vidRes.json();
                    if(vidData.items) {
                        vidData.items.forEach(v => {
                            const dur = v.contentDetails.duration || 'PT0S';
                            let hMatch = dur.match(/(\d+)H/);
                            let mMatch = dur.match(/(\d+)M/);
                            let sMatch = dur.match(/(\d+)S/);
                            
                            let seconds = 0;
                            if(hMatch) seconds += parseInt(hMatch[1]) * 3600;
                            if(mMatch) seconds += parseInt(mMatch[1]) * 60;
                            if(sMatch) seconds += parseInt(sMatch[1]);
                            
                            // 3分（180秒）未満ならショート判定
                            const isShort = seconds < 180;
                            vidStats[v.id] = { views: parseInt(v.statistics.viewCount || 0), isShort };
                        });
                    }
                }

                const todayStr = new Date().toISOString().slice(0,10);
                let currentVideos = await Store.getYTVideos(c.id);

                // 重複排除処理（DBに同じ動画が複数保存されている場合は古いものを削除）
                const uniqueKws = new Set();
                const toDelete = [];
                currentVideos = currentVideos.filter(v => {
                    if(!v.kw || v.kw.length !== 11) return true; // kwがIDじゃないものはパス
                    if(uniqueKws.has(v.kw)) {
                        toDelete.push(v.id);
                        return false;
                    }
                    uniqueKws.add(v.kw);
                    return true;
                });
                for(let dId of toDelete) {
                    await Store.deleteCustomer('youtube_video', dId); // state.jsにdeleteCustomerメソッドがあることを利用
                }

                // 取得したアイテム自体の重複も排除
                const processedIds = new Set();

                for (const item of allItems) {
                    const vIdStr = item.snippet.resourceId.videoId;
                    if(processedIds.has(vIdStr)) continue;
                    processedIds.add(vIdStr);

                    const title = item.snippet.title;
                    const date = item.snippet.publishedAt.slice(0,10);
                    const vs = vidStats[vIdStr] || { views: 0, isShort: false };

                    let existing = currentVideos.find(v => v.title === title || (v.kw && v.kw.includes(vIdStr)));
                    if (existing) {
                        let h = existing.history || [];
                        h = h.filter(x => x.date !== todayStr);
                        h.push({ date: todayStr, views: vs.views, imps: existing.imps||0, ctr: existing.ctr||0 });
                        h.sort((a,b) => new Date(a.date) - new Date(b.date));
                        await Store.updateYTVideo(existing.id, { ...existing, history: h, title: title, views: vs.views, isShort: vs.isShort });
                    } else {
                        const newId = Date.now() + Math.floor(Math.random() * 1000);
                        const newVid = {
                            id: newId,
                            channelId: c.id,
                            title: title,
                            date: date,
                            views: vs.views,
                            imps: 0,
                            ctr: 0,
                            kw: vIdStr, 
                            isShort: vs.isShort,
                            history: [{ date: todayStr, views: vs.views, imps: 0, ctr: 0 }]
                        };
                        await Store.addYTVideo(newVid);
                        currentVideos.push(newVid); // 配列にも追加し、以降の重複処理で検知させる
                    }
                }
                if(!isSilent) {
                    alert('取得完了しました!');
                    App.navigate('youtube');
                }
            } catch(e) {
                if(!isSilent) alert('API取得エラー: ' + e.message);
            }
        };

        // Videos
        const formVid = document.getElementById('yt-add-video-form');
        if (formVid) formVid.addEventListener('submit', async (e) => {
            e.preventDefault();
            if(!selectedChannelId) return;

            const id = document.getElementById('v-id').value;
            const viewsStr = document.getElementById('v-views').value || "0";
            const impsStr = document.getElementById('v-imps').value || "0";
            const ctrStr = document.getElementById('v-ctr').value || "0";
            
            const firstData = {
                date: document.getElementById('v-date').value,
                views: parseInt(viewsStr),
                imps: parseInt(impsStr),
                ctr: parseFloat(ctrStr)
            };

            const data = {
                channelId: selectedChannelId,
                title: document.getElementById('v-title').value,
                date: document.getElementById('v-date').value,
                views: firstData.views,
                imps: firstData.imps,
                ctr: firstData.ctr,
                kw: document.getElementById('v-kw').value,
                history: [firstData] // base history snapshot
            };

            if (id) {
                // Keep existing history, just update base info
                const old = videos.find(x => x.id == id);
                if (old) {
                    data.history = old.history; // prevent overwrite
                    data.channelId = old.channelId;
                }
                await Store.updateYTVideo(id, data);
            } else {
                await Store.addYTVideo(data);
            }
            App.navigate('youtube');
        });

        window.editVideo = (id) => {
            const v = videos.find(x => x.id == id);
            if (!v) return;
            document.getElementById('v-id').value = v.id;
            document.getElementById('v-title').value = v.title;
            document.getElementById('v-date').value = v.date;
            document.getElementById('v-views').value = v.views;
            document.getElementById('v-imps').value = v.imps;
            document.getElementById('v-ctr').value = v.ctr;
            document.getElementById('v-kw').value = v.kw || '';
            document.getElementById('yt-video-add-modal').classList.add('active');
        };

        window.updateVideoData = (id) => {
            const v = videos.find(x => x.id == id);
            if (!v) return;
            document.getElementById('uv-id').value = v.id;
            // auto fill latest or empty
            const h = v.history || [];
            const latest = h[h.length - 1] || v;
            document.getElementById('uv-views').value = latest.views;
            document.getElementById('uv-imps').value = latest.imps;
            document.getElementById('uv-ctr').value = latest.ctr;
            document.getElementById('yt-video-update-modal').classList.add('active');
        };

        const formUpdVid = document.getElementById('yt-update-video-form');
        if (formUpdVid) formUpdVid.addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('uv-id').value;
            const v = videos.find(x => x.id == id);
            if (!v) return;

            const newSnapshot = {
                date: document.getElementById('uv-date').value,
                views: parseInt(document.getElementById('uv-views').value),
                imps: parseInt(document.getElementById('uv-imps').value),
                ctr: parseFloat(document.getElementById('uv-ctr').value)
            };

            const h = v.history || [];
            
            // If updating on the exact same date, optionally replace it. Let's just push it.
            // Or better, filter out the same date if it already exists to overwrite it.
            const newHistory = h.filter(x => x.date !== newSnapshot.date);
            newHistory.push(newSnapshot);
            // sort by date just in case
            newHistory.sort((a,b) => new Date(a.date) - new Date(b.date));

            await Store.updateYTVideo(id, { ...v, history: newHistory });
            App.navigate('youtube');
        });

        // LINE API Realtime Sync
        window.syncLINERealtime = async () => {
            if(!selectedLineId) return;
            const line = lines.find(x => x.id == selectedLineId);
            if(!line) return;

            try {
                const btn = event.target.closest('button');
                const originalHtml = btn.innerHTML;
                btn.innerHTML = '<i class="ph ph-spinner-gap spinning"></i> 同期中...';
                btn.disabled = true;

                const res = await fetch('/api/line');
                const data = await res.json();

                if(!res.ok) throw new Error(data.error || 'LINE API通信エラー');

                // 取得できた数字（前日時点の確定値）
                const followers = data.followers;
                const blocks = data.blocks;
                const targetedReaches = data.targetedReaches;
                const dateRaw = data.date; // 20240420
                const formattedDate = `${dateRaw.slice(0,4)}-${dateRaw.slice(4,6)}-${dateRaw.slice(6,8)}`;

                let h = line.history || [];
                // 同じ日付のデータがあれば上書き、なければ追加
                h = h.filter(x => x.date !== formattedDate);
                h.push({ 
                    date: formattedDate, 
                    subs: followers, 
                    blocks: blocks,
                    targetedReaches: targetedReaches
                });
                h.sort((a,b) => new Date(a.date) - new Date(b.date));

                await Store.updateYTLine(line.id, { ...line, history: h });
                
                alert(`LINE APIから同期完了！\n日付: ${formattedDate}\n友だち総数: ${followers}\n実質友だち数: ${targetedReaches}\nブロック数: ${blocks}`);
                App.navigate('youtube');
            } catch(e) {
                alert('同期エラー: ' + e.message);
                console.error(e);
            } finally {
                // Re-rendering happens with Navigate, no need to reset button state manually if everything ok
            }
        };

        window.addLine = () => {
            document.getElementById('l-id').value = '';
            document.getElementById('l-name').value = '';
            document.getElementById('l-subs').value = '';
            document.getElementById('yt-line-modal').classList.add('active');
        };

        window.updateLine = (id) => {
            const l = lines.find(x => x.id == id);
            if (!l) return;
            document.getElementById('l-id').value = l.id;
            document.getElementById('l-name').value = l.name;
            document.getElementById('l-channel').value = l.channelId;
            const h = l.history || [];
            const latest = h[h.length - 1] || { subs: 0 };
            document.getElementById('l-subs').value = latest.subs;
            document.getElementById('yt-line-modal').classList.add('active');
        };

        const formLine = document.getElementById('yt-add-line-form');
        if (formLine) formLine.addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('l-id').value;
            const date = document.getElementById('l-date').value;
            const subs = parseInt(document.getElementById('l-subs').value);

            const newSnapshot = { date, subs };

            if (id) {
                const l = lines.find(x => x.id == id);
                let h = l.history || [];
                h = h.filter(x => x.date !== date); // overwrite if same date
                h.push(newSnapshot);
                h.sort((a,b) => new Date(a.date) - new Date(b.date));
                
                await Store.updateYTLine(id, {
                    name: document.getElementById('l-name').value,
                    channelId: document.getElementById('l-channel').value,
                    history: h
                });
            } else {
                await Store.addYTLine({
                    name: document.getElementById('l-name').value,
                    channelId: document.getElementById('l-channel').value,
                    history: [newSnapshot]
                });
            }
            App.navigate('youtube');
        });
    });
};

App.Pages.youtube_short = async function(targetScriptId = null) {
    window.ytVideoTypeMode = 'short';
    window.ytActiveTab = 'script';
    await App.Pages.youtube(targetScriptId);
};
