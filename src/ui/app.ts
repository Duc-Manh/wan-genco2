import type {
  WanVertex,
  WanEdge,
  WanStationInfo,
  RegionId,
  ViewportState,
} from '../types/wan.ts';
import {
  DIAGRAM_BOUNDS,
  CATEGORY_META,
  STATIONS,
  VERTICES,
  EDGES,
} from '../data/wanElements.ts';
import { buildDiagramSvg } from '../renderer/svgDiagram.ts';
import { GanttModal } from './ganttModal.ts';
import { WanReport } from './wanReport.ts';
import { AtttReport } from './atttReport.ts';
import { RmccReport } from './rmccReport.ts';
import { BangThongModal } from './bangthongModal.ts';
import { AuthWidget, AuthManager } from './authWidget.ts';
import { VisitStore } from '../data/visitData.ts';

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface ElementCustomEdit {
  plainText?: string;
  category?: DeviceCategory | CableCategory;
  parameter?: string;
  region?: RegionId;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  x?: number;
  y?: number;
}

interface RegionPreset {
  id: RegionId;
  label: string;
  bounds: { x: number; y: number; w: number; h: number };
}

const REGION_PRESETS: RegionPreset[] = [
  {
    id: 'all',
    label: 'Toàn mạng',
    bounds: { x: 100, y: 100, w: 6020, h: 4040 },
  },
  {
    id: 'north',
    label: 'Miền Bắc và Trung Sơn',
    bounds: { x: 1300, y: 150, w: 3450, h: 1220 },
  },
  {
    id: 'north-central',
    label: 'Cụm Quảng Trị',
    bounds: { x: 700, y: 1380, w: 1450, h: 1200 },
  },
  {
    id: 'central',
    label: 'Quảng Nam - Đà Nẵng (A3)',
    bounds: { x: 1550, y: 1220, w: 2200, h: 1450 },
  },
  {
    id: 'south-central',
    label: 'An Khê - Sông Ba Hạ',
    bounds: { x: 3300, y: 1420, w: 1650, h: 1500 },
  },
  {
    id: 'south',
    label: 'Miền Nam và Cần Thơ (A2)',
    bounds: { x: 1450, y: 2550, w: 3100, h: 1300 },
  },
  {
    id: 'legend',
    label: 'Bảng Ghi Chú',
    bounds: { x: 350, y: 2600, w: 1020, h: 1020 },
  },
];

const CATEGORY_LABELS: Record<string, string> = {
  'evnict-managed': 'Thiết bị truyền dẫn hiện tại EVNICT quản lý',
  'genco2-sdh': 'Thiết bị truyền dẫn của GENCO2',
  'evnict-sdh': 'Thiết bị truyền dẫn của EVNICT',
  'ptc-sdh': 'Thiết bị truyền dẫn PTCx',
  'cpc-sdh': 'Thiết bị truyền dẫn EVNCPC',
  'mpls-ot': 'Thiết bị MPLS-TP (OT) của GENCO2',
  'mpls-it': 'Thiết bị MPLS-TP (IT) của GENCO2',
  'otn-evnict': 'Thiết bị truyền dẫn OTN của EVNICT',
  'otn-genco2': 'Thiết bị truyền dẫn OTN trang bị mới của GENCO2',
  station: 'Trạm biến áp / Nhà máy điện / Văn phòng',
  boundary: 'Khung ranh giới trạm',
  cloud: 'Mạng truyền dẫn (Cloud)',
  icon: 'Biểu tượng thiết bị / Trạm',
  annotation: 'Nhãn thông tin / Khoảng cách cáp',
  legend: 'Mục bảng GHI CHÚ',
  frame: 'Khung bản vẽ',
  'cable-genco2': 'Cáp quang Genco2 vận hành',
  'cable-ptc': 'Cáp quang PTCx vận hành',
  'cable-evnict': 'Cáp quang EVNICT vận hành',
  'cable-cpc': 'Cáp quang EVNCPC vận hành',
  'cable-npt': 'Cáp quang EVNNPT vận hành',
  'cable-viettel': 'Cáp quang VIETTEL vận hành',
  'cable-legend': 'Mẫu cáp trong bảng GHI CHÚ',
};

const REGION_LABELS: Record<RegionId, string> = {
  all: 'Toàn mạng',
  north: 'Miền Bắc và Bắc Trung Bộ',
  'north-central': 'Bắc Trung Bộ (Cụm Quảng Trị)',
  central: 'Trung Trung Bộ (Quảng Nam - Đà Nẵng)',
  'south-central': 'Nam Trung Bộ và Tây Nguyên',
  south: 'Miền Nam và ĐBSCL',
  legend: 'Bảng Ghi Chú',
};

export class WanApp {
  private container: HTMLElement;
  private vertices: WanVertex[];
  private edges: WanEdge[];
  private vertexMap = new Map<string, WanVertex>();
  private edgeMap = new Map<string, WanEdge>();
  private svgElement!: SVGSVGElement;
  private viewportGroup!: SVGGElement;
  private canvasWrapper!: HTMLElement;
  private minimapSvg!: SVGSVGElement;
  private minimapRect!: SVGRectElement;
  private tooltipEl!: HTMLElement;

  private elementDomMap = new Map<string, SVGGElement>();
  private boundaryElements: SVGGElement[] = [];
  private edgeLabelElements: SVGGElement[] = [];

  private viewport: ViewportState = { x: 0, y: 0, scale: 0.22 };
  private isPanning = false;
  private panStartX = 0;
  private panStartY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;

  private activeSidebarTab: 'legend' | 'stations' | 'stats' = 'legend';
  private sidebarCollapsed = false;
  private activeRegion: RegionId = 'all';
  private activeProjectGroup: 'wan' | 'atantt' | 'rmcc' = 'wan';
  private stationTypeFilter: string = 'ALL';
  private stationSearchQuery: string = '';
  private globalSearchQuery: string = '';

  private isolatedCategory: string | null = null;
  private hiddenCategories = new Set<string>();
  private showGrid = true;
  private showBoundaries = true;
  private showEdgeLabels = true;
  private showMinimap = true;

  private actualProgressMode = false;
  private activeProgressIds = new Set<string>();
  private activeProgressNodes: WanVertex[] = [];
  private minimapProgressLayer: SVGGElement | null = null;
  private visitModalOverlay: HTMLElement | null = null;

  private selectedId: string | null = null;
  private ganttModal!: GanttModal;
  private wanReport!: WanReport;
  private atttReport!: AtttReport;
  private rmccReport!: RmccReport;
  private bangThongModal!: BangThongModal;
  private authWidget!: AuthWidget;

  constructor(container: HTMLElement) {
    this.container = container;
    // Clone data so live edits can be reset if desired
    this.vertices = structuredClone(VERTICES);
    this.edges = structuredClone(EDGES);
    this.loadCustomEdits();
    this.rebuildLookupMaps();
  }

  private loadCustomEdits(): void {
    try {
      const raw = localStorage.getItem('wan_custom_elements_v1');
      if (!raw) return;
      const edits: Record<string, ElementCustomEdit> = JSON.parse(raw);
      for (const v of this.vertices) {
        if (edits[v.id]) {
          const edit = edits[v.id];
          if (edit.plainText !== undefined) {
            v.plainText = edit.plainText;
            if (v.lines.length > 0 && v.lines[0].runs.length > 0) {
              v.lines[0].runs[0].text = edit.plainText;
            }
          }
          if (edit.category) v.category = edit.category as DeviceCategory;
          if (edit.parameter !== undefined) v.parameter = edit.parameter;
          if (edit.region) v.region = edit.region;
          if (edit.fillColor !== undefined) v.fillColor = edit.fillColor;
          if (edit.strokeColor !== undefined) v.strokeColor = edit.strokeColor;
          if (edit.strokeWidth !== undefined) v.strokeWidth = edit.strokeWidth;
          if (edit.x !== undefined) v.x = edit.x;
          if (edit.y !== undefined) v.y = edit.y;
        }
      }
      for (const e of this.edges) {
        if (edits[e.id]) {
          const edit = edits[e.id];
          if (edit.plainText !== undefined) {
            e.labelPlainText = edit.plainText;
            if (e.labelLines.length > 0 && e.labelLines[0].runs.length > 0) {
              e.labelLines[0].runs[0].text = edit.plainText;
            }
          }
          if (edit.category) e.category = edit.category as CableCategory;
          if (edit.parameter !== undefined) e.parameter = edit.parameter;
          if (edit.region) e.region = edit.region;
          if (edit.strokeColor !== undefined) e.strokeColor = edit.strokeColor;
          if (edit.strokeWidth !== undefined) e.strokeWidth = edit.strokeWidth;
        }
      }
    } catch { }
  }

  private saveCustomEdit(id: string, edit: ElementCustomEdit): void {
    try {
      const raw = localStorage.getItem('wan_custom_elements_v1') || '{}';
      const edits = JSON.parse(raw);
      edits[id] = { ...(edits[id] || {}), ...edit };
      localStorage.setItem('wan_custom_elements_v1', JSON.stringify(edits));
    } catch { }
  }

  private resetCustomEdit(id: string): void {
    try {
      const raw = localStorage.getItem('wan_custom_elements_v1') || '{}';
      const edits = JSON.parse(raw);
      delete edits[id];
      localStorage.setItem('wan_custom_elements_v1', JSON.stringify(edits));
      this.vertices = structuredClone(VERTICES);
      this.edges = structuredClone(EDGES);
      this.loadCustomEdits();
      this.rebuildLookupMaps();
      this.initDiagramSvg();
      this.updateViewportTransform();
      this.renderInspector();
      this.renderSidebarContent();
    } catch { }
  }

  private async loadInforData(): Promise<void> {
    try {
      let items: any[] = [];
      const res = await fetch('/api/infor').catch(() => null);
      if (res && res.ok) {
        items = await res.json();
      } else {
        const fallbackRes = await fetch('/data/infor.json').catch(() => null);
        if (fallbackRes && fallbackRes.ok) {
          items = await fallbackRes.json();
        }
      }

      if (Array.isArray(items) && items.length > 0) {
        const itemMap = new Map<string, any>();
        for (const it of items) {
          if (it.id) itemMap.set(String(it.id), it);
        }

        for (const v of this.vertices) {
          const it = itemMap.get(String(v.id));
          if (it) {
            if (it.parameter !== undefined && it.parameter !== '') v.parameter = it.parameter;
            if (it.start !== undefined) v.startDate = String(it.start || '');
            if (it.end !== undefined) v.endDate = String(it.end || '');
            if (it.categoryCode && CATEGORY_LABELS[it.categoryCode as DeviceCategory]) {
              v.category = it.categoryCode as DeviceCategory;
            }
            if (it.regionCode && REGION_LABELS[it.regionCode as RegionId]) {
              v.region = it.regionCode as RegionId;
            }
          }
        }

        for (const e of this.edges) {
          const it = itemMap.get(String(e.id));
          if (it) {
            if (it.parameter !== undefined && it.parameter !== '') e.parameter = it.parameter;
            if (it.categoryCode && CATEGORY_LABELS[it.categoryCode as CableCategory]) {
              e.category = it.categoryCode as CableCategory;
            }
            if (it.regionCode && REGION_LABELS[it.regionCode as RegionId]) {
              e.region = it.regionCode as RegionId;
            }
          }
        }

        // Re-apply local custom edits over the loaded base data
        this.loadCustomEdits();
        this.rebuildLookupMaps();
        if (this.svgElement) {
          this.initDiagramSvg();
          this.updateViewportTransform();
        }
        if (this.actualProgressMode) {
          this.recomputeActualProgress(false);
        }
        this.renderSidebarContent();
        if (this.selectedId) {
          this.renderInspector();
        }
      }
    } catch (err) {
      console.warn('Could not load infor dataset:', err);
    }
  }

  private initVisitStats(): void {
    this.updateVisitUI();

    // Lắng nghe thay đổi lượt truy cập để cập nhật UI
    window.addEventListener('wan:visits-changed', () => {
      this.updateVisitUI();
    });

    // Đồng bộ ngay với máy chủ
    VisitStore.syncWithServer().then(() => {
      this.updateVisitUI();
    });

    // Cập nhật đồng hồ thời gian thực mỗi 1 giây
    setInterval(() => {
      const nowStr = VisitStore.getRealtimeClockString();
      const clockEl = this.container.querySelector('#wan-visit-live-clock');
      if (clockEl) {
        clockEl.textContent = nowStr;
      }
      const modalClockEl = this.visitModalOverlay?.querySelector('#wan-visit-modal-clock');
      if (modalClockEl) {
        modalClockEl.textContent = nowStr;
      }
    }, 1000);

    // Tự động đồng bộ số liệu thời gian thực từ máy chủ định kỳ mỗi 5 giây
    setInterval(() => {
      VisitStore.syncWithServer();
    }, 5000);

    // Khi người dùng rê chuột vào nút Lượt truy cập, đồng bộ và làm mới UI ngay lập tức
    const wrapper = this.container.querySelector('#wan-visit-dropdown-wrapper');
    wrapper?.addEventListener('mouseenter', () => {
      this.updateVisitUI();
      VisitStore.syncWithServer().then(() => {
        this.updateVisitUI();
      });
    });

    // Khi nhấn nút Lượt truy cập, mở bảng Thống kê lượt truy cập chi tiết
    this.container.querySelector('#btn-visit-stats')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openVisitStatsModal();
    });

    // Ghi nhận lượt truy cập của tài khoản đơn vị đăng nhập trong phiên làm việc
    if (AuthManager.isAuthenticated()) {
      const loggedUnit = AuthManager.getLoggedInUnit();
      const sessionKey = `wan_session_visit_${loggedUnit}`;
      if (!sessionStorage.getItem(sessionKey)) {
        sessionStorage.setItem(sessionKey, '1');
        VisitStore.recordVisit(loggedUnit);
      }
    }
  }

  private updateVisitUI(): void {
    const popover = this.container.querySelector('#wan-visit-popover');
    if (popover) {
      popover.innerHTML = VisitStore.renderPopoverHtml();
    }
    const badge = this.container.querySelector('#visit-badge-today');
    if (badge) {
      badge.textContent = VisitStore.formatNumber(VisitStore.getTodayTotal());
    }
    const modalBody = this.visitModalOverlay?.querySelector('#wan-visit-modal-body');
    if (modalBody) {
      modalBody.innerHTML = VisitStore.renderModalBodyHtml();
    }
  }

  private openVisitStatsModal(): void {
    if (!this.visitModalOverlay) {
      const overlay = document.createElement('div');
      overlay.className = 'wan-visit-modal-overlay';
      overlay.id = 'wan-visit-modal-overlay';
      overlay.innerHTML = `
        <div class="wan-visit-modal" role="dialog" aria-modal="true" aria-labelledby="wan-visit-modal-title">
          <div class="wan-visit-modal-header">
            <div class="wan-visit-modal-title-group">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
              <div>
                <h3 id="wan-visit-modal-title">BẢNG THỐNG KÊ LƯỢT TRUY CẬP</h3>
                <span class="wan-visit-modal-subtitle">Hệ thống giám sát tiến độ CNTT EVNGENCO2</span>
              </div>
            </div>
            <div class="wan-visit-modal-header-actions">
              <button class="wan-visit-modal-refresh-btn" id="btn-refresh-visit-modal" title="Làm mới số liệu từ máy chủ">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <polyline points="23 4 23 10 17 10"/>
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
                <span>Làm mới</span>
              </button>
              <button class="wan-visit-modal-close-btn" id="btn-close-visit-modal" title="Đóng bảng (Esc)">&times;</button>
            </div>
          </div>
          <div class="wan-visit-modal-body" id="wan-visit-modal-body">
            ${VisitStore.renderModalBodyHtml()}
          </div>
        </div>
      `;

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          this.closeVisitStatsModal();
        }
      });

      overlay.querySelector('#btn-close-visit-modal')?.addEventListener('click', () => {
        this.closeVisitStatsModal();
      });

      overlay.querySelector('#btn-refresh-visit-modal')?.addEventListener('click', async () => {
        await VisitStore.syncWithServer();
        this.updateVisitUI();
        this.showToast('Đã cập nhật số liệu lượt truy cập mới nhất.');
      });

      this.container.appendChild(overlay);
      this.visitModalOverlay = overlay;
    } else {
      const modalBody = this.visitModalOverlay.querySelector('#wan-visit-modal-body');
      if (modalBody) {
        modalBody.innerHTML = VisitStore.renderModalBodyHtml();
      }
    }

    requestAnimationFrame(() => {
      this.visitModalOverlay?.classList.add('open');
    });

    VisitStore.syncWithServer().then(() => {
      this.updateVisitUI();
    });
  }

  private closeVisitStatsModal(): void {
    if (!this.visitModalOverlay) return;
    const overlay = this.visitModalOverlay;
    overlay.classList.remove('open');
    this.visitModalOverlay = null;
    setTimeout(() => {
      overlay.remove();
    }, 180);
  }

  private rebuildLookupMaps(): void {
    this.vertexMap.clear();
    this.edgeMap.clear();
    for (const v of this.vertices) this.vertexMap.set(v.id, v);
    for (const e of this.edges) this.edgeMap.set(e.id, e);
  }

  public mount(): void {
    this.renderShell();
    this.ganttModal = new GanttModal(this.container);
    this.wanReport = new WanReport(this.container);
    this.atttReport = new AtttReport(this.container);
    this.rmccReport = new RmccReport(this.container);
    this.bangThongModal = new BangThongModal(this.container);
    this.authWidget = new AuthWidget(this.container);
    this.authWidget.mount();
    this.initDiagramSvg();
    this.initMinimap();
    this.bindEvents();
    this.renderSidebarContent();
    this.renderInspector();
    this.loadInforData();
    this.initVisitStats();

    // Trên màn hình tablet/mobile, mặc định thu gọn sidebar để không che khuất sơ đồ
    if (window.innerWidth <= 860) {
      this.sidebarCollapsed = true;
      const sb = this.container.querySelector('#wan-sidebar');
      sb?.classList.add('collapsed');
      const btnSidebar = this.container.querySelector('#btn-toggle-sidebar');
      btnSidebar?.setAttribute('title', 'Mở rộng bảng điều khiển');
    }

    requestAnimationFrame(() => {
      this.zoomToBounds(REGION_PRESETS[0].bounds, false);
    });
  }

  private renderShell(): void {
    this.container.innerHTML = `
      <div class="wan-layout">
        <!-- Top Header Bar -->
        <header class="wan-header">
          <div class="wan-brand">
            <img src="./assets/logo.png" alt="EVNGENCO2" class="wan-brand-logo" />
            <div class="wan-brand-titles">
              <h1>SƠ ĐỒ MẠNG TRUYỀN DẪN VIỄN THÔNG EVNGENCO2</h1>
            </div>
          </div>

          <!-- Search Box -->
          <div class="wan-search-box">
            <svg class="wan-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"/>
              <line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              id="wan-global-search"
              type="text"
              placeholder="Tìm trạm (500kV Hòa Bình, A2, Phả Lại...) hoặc thiết bị (NPT-1050, RIBBON 9904X)..."
              autocomplete="off"
            />
            <button id="btn-clear-search" class="wan-search-clear hidden" title="Xóa tìm kiếm">&times;</button>
            <div id="wan-search-dropdown" class="wan-search-dropdown hidden"></div>
          </div>

          <!-- Toolbar Actions -->
          <div class="wan-toolbar">
            <div class="wan-btn-group">
              <button id="btn-zoom-out" class="wan-tool-btn" title="Thu nhỏ (-)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="5" y1="12" x2="19" y2="12"/></svg>
              </button>
              <span id="wan-zoom-label" class="wan-zoom-readout">22%</span>
              <button id="btn-zoom-in" class="wan-tool-btn" title="Phóng to (+)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              </button>
              <button id="btn-zoom-fit" class="wan-tool-btn" title="Vừa màn hình (F)">Vừa khung</button>
              <button id="btn-zoom-100" class="wan-tool-btn" title="Tỷ lệ thực 100% (0)">100%</button>
            </div>

            <div class="wan-btn-group">
              <button id="btn-toggle-grid" class="wan-tool-btn active" title="Bật/Tắt lưới kỹ thuật">Lưới</button>
              <button id="btn-toggle-boundaries" class="wan-tool-btn active" title="Bật/Tắt khung nét đứt ranh giới trạm">Ranh giới</button>
              <button id="btn-toggle-labels" class="wan-tool-btn active" title="Bật/Tắt nhãn thông số trên tuyến cáp">Nhãn cáp</button>
            </div>

            <div class="wan-btn-group">
              <button id="btn-export-svg" class="wan-tool-btn wan-btn-primary" title="Tải xuống file vector SVG">Xuất SVG</button>
              <button id="btn-export-png" class="wan-tool-btn" title="Tải xuống ảnh PNG độ phân giải cao">Xuất PNG</button>
              <button id="btn-export-excel" class="wan-tool-btn" title="Tải xuống file dữ liệu các phần tử infor.xlsx">Xuất Excel</button>
            </div>
          </div>
        </header>

        <!-- Region Quick-Jump Bar -->
        <nav class="wan-region-bar" id="wan-region-bar">
          <span class="wan-region-title">Khu vực:</span>
          ${REGION_PRESETS.map(
      (r) => `
            <button class="wan-region-pill ${r.id === 'all' ? 'active' : ''}" data-region="${r.id}">
              ${r.label}
            </button>
          `
    ).join('')}
          <div class="wan-region-divider"></div>
          <button class="wan-region-pill wan-region-btn-bangthong" id="btn-open-bangthong" title="Xem bảng thông tin Băng thông dự án (bangthong.xlsx)">
            Băng thông dự án
          </button>
          <div class="wan-visit-dropdown-wrapper" id="wan-visit-dropdown-wrapper">
            <button class="wan-region-pill wan-region-btn-visits" id="btn-visit-stats" title="Xem thống kê lượt truy cập các đơn vị">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
              <span>Lượt truy cập</span>
              <span class="wan-visit-badge" id="visit-badge-today">0</span>
            </button>
            <div class="wan-visit-popover" id="wan-visit-popover">
              ${VisitStore.renderPopoverHtml()}
            </div>
          </div>
        </nav>

        <!-- Sub Navigation Bar (3 Nhóm Dự Án) -->
        <nav class="wan-subnav-bar" id="wan-subnav-bar">
          <!-- 3 Nhóm dự án Tabs -->
          <div class="wan-project-groups" id="wan-project-groups">
            <button class="wan-project-tab active" data-project="wan" title="Nhóm dự án mạng WAN EVNGENCO2">
              <span class="wan-project-dot"></span> Dự án WAN
            </button>
            <button class="wan-project-tab" data-project="atantt" title="Nhóm dự án An toàn an ninh thông tin EVNGENCO2">
              <span class="wan-project-dot"></span> Dự án An toàn an ninh thông tin
            </button>
            <button class="wan-project-tab" data-project="rmcc" title="Nhóm dự án Trung tâm RMCC EVNGENCO2">
              <span class="wan-project-dot"></span> Dự án Trung tâm RMCC
            </button>
          </div>

          <div class="wan-subnav-spacer"></div>

          <!-- Nội dung nhóm 1: Dự án WAN -->
          <div class="wan-project-pane" id="pane-project-wan">
            <div class="wan-subnav-group">
              <button class="wan-subnav-item active" data-subnav="progress-tier3">Tiến độ cấp 3</button>
              <button class="wan-subnav-item" data-subnav="actual-progress" id="btn-wan-actual-progress">Tiến độ thực tế theo văn bản 824/CV-ENSO</button>
              <button class="wan-subnav-item" data-subnav="deployment">Triển khai thực tế</button>
              <button class="wan-subnav-item" data-subnav="discussion">Góp ý thảo luận</button>
            </div>
          </div>

          <!-- Nội dung nhóm 2: Dự án An toàn an ninh thông tin -->
          <div class="wan-project-pane" id="pane-project-atantt" style="display: none;">
            <span class="wan-hint-text">Dự án An toàn an ninh thông tin EVNGENCO2</span>
            <div class="wan-subnav-group">
              <button class="wan-subnav-item active" data-subnav="atantt-progress">Tiến độ cấp 3</button>
              <button class="wan-subnav-item" data-subnav="atantt-actual-progress">Tiến độ thực tế</button>
              <button class="wan-subnav-item" data-subnav="atantt-deployment">Triển khai thực tế</button>
              <button class="wan-subnav-item" data-subnav="atantt-discussion">Góp ý thảo luận</button>
            </div>
          </div>

          <!-- Nội dung nhóm 3: Dự án Trung tâm RMCC -->
          <div class="wan-project-pane" id="pane-project-rmcc" style="display: none;">
            <span class="wan-hint-text">Dự án Trung tâm RMCC EVNGENCO2</span>
            <div class="wan-subnav-group">
              <button class="wan-subnav-item active" data-subnav="rmcc-progress">Tiến độ cấp 3</button>
              <button class="wan-subnav-item" data-subnav="rmcc-actual-progress">Tiến độ thực tế</button>
              <button class="wan-subnav-item" data-subnav="rmcc-deployment">Triển khai thực tế</button>
              <button class="wan-subnav-item" data-subnav="rmcc-discussion">Góp ý thảo luận</button>
            </div>
          </div>
        </nav>

        <!-- Hàng Danh mục Tài liệu & Hàng hoá thiết bị (Chia theo 3 Nhóm Dự Án) -->
        <nav class="wan-extra-bar" id="wan-extra-bar">
          <span class="wan-hint-text">Cuộn chuột để Phóng to/Thu nhỏ • Kéo chuột để Di chuyển • Nhấn vào Thiết bị/Tuyến cáp để xem và sửa</span>

          <!-- Nhóm 1: Dự án WAN (Màu xanh lục) -->
          <div class="wan-extra-pane" id="pane-extra-wan">
            <div class="wan-extra-spacer"></div>

            <!-- Nhóm nút bên phải: Chủ trương đầu tư, Báo cáo nghiên cứu khả thi, Hàng hoá thiết bị -->
            <div class="wan-extra-group right">
              <button class="wan-extra-btn" id="btn-wan-chutruong" data-action="chutruong" data-project="wan" title="Chủ trương đầu tư - Dự án WAN">
                <span>Chủ trương đầu tư</span>
              </button>
              <button class="wan-extra-btn" id="btn-wan-baocao-nckh" data-action="nckh" data-project="wan" title="Báo cáo nghiên cứu khả thi - Dự án WAN">
                <span>Báo cáo nghiên cứu khả thi</span>
              </button>
              <button class="wan-extra-btn" id="btn-wan-hanghoa-thietbi" data-action="hanghoa" data-project="wan" title="Hàng hoá thiết bị - Dự án WAN">
                <span>Hàng hoá thiết bị</span>
              </button>
            </div>
          </div>

          <!-- Nhóm 2: Dự án An toàn an ninh thông tin (Màu cam) -->
          <div class="wan-extra-pane" id="pane-extra-atantt" style="display: none;">
            <div class="wan-extra-spacer"></div>

            <!-- Nhóm nút bên phải: Chủ trương đầu tư, Báo cáo nghiên cứu khả thi, Hàng hoá thiết bị -->
            <div class="wan-extra-group right">
              <button class="wan-extra-btn" id="btn-atantt-chutruong" data-action="chutruong" data-project="atantt" title="Chủ trương đầu tư - Dự án An toàn an ninh thông tin">
                <span>Chủ trương đầu tư</span>
              </button>
              <button class="wan-extra-btn" id="btn-atantt-baocao-nckh" data-action="nckh" data-project="atantt" title="Báo cáo nghiên cứu khả thi - Dự án An toàn an ninh thông tin">
                <span>Báo cáo nghiên cứu khả thi</span>
              </button>
              <button class="wan-extra-btn" id="btn-atantt-hanghoa-thietbi" data-action="hanghoa" data-project="atantt" title="Hàng hoá thiết bị - Dự án An toàn an ninh thông tin">
                <span>Hàng hoá thiết bị</span>
              </button>
            </div>
          </div>

          <!-- Nhóm 3: Dự án Trung tâm RMCC (Màu xanh dương) -->
          <div class="wan-extra-pane" id="pane-extra-rmcc" style="display: none;">
            <div class="wan-extra-spacer"></div>

            <!-- Nhóm nút bên phải: Chủ trương đầu tư, Báo cáo nghiên cứu khả thi, Hàng hoá thiết bị -->
            <div class="wan-extra-group right">
              <button class="wan-extra-btn" id="btn-rmcc-chutruong" data-action="chutruong" data-project="rmcc" title="Chủ trương đầu tư - Dự án Trung tâm RMCC">
                <span>Chủ trương đầu tư</span>
              </button>
              <button class="wan-extra-btn" id="btn-rmcc-baocao-nckh" data-action="nckh" data-project="rmcc" title="Báo cáo nghiên cứu khả thi - Dự án Trung tâm RMCC">
                <span>Báo cáo nghiên cứu khả thi</span>
              </button>
              <button class="wan-extra-btn" id="btn-rmcc-hanghoa-thietbi" data-action="hanghoa" data-project="rmcc" title="Hàng hoá thiết bị - Dự án Trung tâm RMCC">
                <span>Hàng hoá thiết bị</span>
              </button>
            </div>
          </div>
        </nav>

        <!-- Thanh hiển thị danh sách tên các nút đang triển khai (Tiến độ thực tế - 1 hàng ngang) -->
        <div class="wan-actual-progress-bar hidden" id="wan-actual-progress-bar"></div>

        <!-- Main Workspace Body -->
        <div class="wan-workspace">
          <!-- Left Sidebar -->
          <aside class="wan-sidebar" id="wan-sidebar">
            <button id="btn-toggle-sidebar" class="wan-sidebar-toggle-tab" title="Thu gọn bảng điều khiển" aria-label="Thu gọn/Mở rộng bảng điều khiển">
              <svg class="wan-toggle-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>
            <div class="wan-sidebar-tabs">
              <button class="wan-tab-btn active" data-tab="legend">Ghi chú và Lọc</button>
              <button class="wan-tab-btn" data-tab="stations">Trạm (${STATIONS.length})</button>
              <button class="wan-tab-btn" data-tab="stats">Thống kê</button>
            </div>
            <div class="wan-sidebar-body" id="wan-sidebar-body"></div>
          </aside>

          <!-- Interactive SVG Canvas -->
          <main class="wan-canvas-wrapper" id="wan-canvas-wrapper">
            <svg id="wan-diagram-svg" class="wan-diagram-svg" xmlns="http://www.w3.org/2000/svg"></svg>

            <!-- Hover Tooltip -->
            <div id="wan-tooltip" class="wan-tooltip hidden"></div>

            <!-- Floating Minimap -->
            <div id="wan-minimap-card" class="wan-minimap-card">
              <div class="wan-minimap-header">
                <span>Bản đồ thu nhỏ (6125 &times; 4138)</span>
                <button id="btn-close-minimap" class="wan-minimap-toggle" title="Ẩn bản đồ thu nhỏ">&ndash;</button>
              </div>
              <svg id="wan-minimap-svg" class="wan-minimap-svg" viewBox="80 80 6080 4080"></svg>
            </div>
          </main>

          <!-- Right Inspector Panel -->
          <aside class="wan-inspector hidden" id="wan-inspector"></aside>
        </div>
      </div>
    `;

    this.svgElement = this.container.querySelector('#wan-diagram-svg') as SVGSVGElement;
    this.canvasWrapper = this.container.querySelector('#wan-canvas-wrapper') as HTMLElement;
    this.minimapSvg = this.container.querySelector('#wan-minimap-svg') as SVGSVGElement;
    this.tooltipEl = this.container.querySelector('#wan-tooltip') as HTMLElement;
  }

  private initDiagramSvg(): void {
    const built = buildDiagramSvg(this.svgElement, this.vertices, this.edges);
    this.elementDomMap = built.elementMap;
    this.boundaryElements = built.boundaryElements;
    this.edgeLabelElements = built.edgeLabelElements;
    this.viewportGroup = this.svgElement.querySelector('#wan-viewport') as SVGGElement;
    this.applyVisualState();
  }

  private initMinimap(): void {
    const ns = 'http://www.w3.org/2000/svg';
    this.minimapSvg.innerHTML = '';

    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('x', '106');
    bg.setAttribute('y', '106');
    bg.setAttribute('width', '6019');
    bg.setAttribute('height', '4032');
    bg.setAttribute('fill', '#ffffff');
    bg.setAttribute('stroke', '#94a3b8');
    bg.setAttribute('stroke-width', '20');
    this.minimapSvg.appendChild(bg);

    // Draw edges in minimap
    for (const e of this.edges) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(e.sourceX));
      line.setAttribute('y1', String(e.sourceY));
      line.setAttribute('x2', String(e.targetX));
      line.setAttribute('y2', String(e.targetY));
      line.setAttribute('stroke', e.strokeColor);
      line.setAttribute('stroke-width', '18');
      line.setAttribute('stroke-opacity', '0.75');
      this.minimapSvg.appendChild(line);
    }

    // Draw boundary boxes và nodes in minimap
    for (const v of this.vertices) {
      if (v.category === 'frame') continue;
      if (v.category === 'boundary' || v.id === '2') {
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', String(v.x));
        r.setAttribute('y', String(v.y));
        r.setAttribute('width', String(v.width));
        r.setAttribute('height', String(v.height));
        r.setAttribute('fill', 'rgba(241, 245, 249, 0.5)');
        r.setAttribute('stroke', v.strokeColor !== 'none' ? v.strokeColor : '#64748b');
        r.setAttribute('stroke-width', '14');
        this.minimapSvg.appendChild(r);
      } else if (v.fillColor !== 'none' && v.fillOpacity > 0 && v.width > 20) {
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', String(v.x));
        r.setAttribute('y', String(v.y));
        r.setAttribute('width', String(v.width));
        r.setAttribute('height', String(v.height));
        r.setAttribute(
          'fill',
          v.fillColor.toLowerCase() === '#ffffff' ? v.strokeColor : v.fillColor
        );
        this.minimapSvg.appendChild(r);
      }
    }

    const progressLayer = document.createElementNS(ns, 'g');
    progressLayer.setAttribute('id', 'wan-minimap-progress-layer');
    this.minimapSvg.appendChild(progressLayer);
    this.minimapProgressLayer = progressLayer;

    const vpRect = document.createElementNS(ns, 'rect');
    vpRect.setAttribute('fill', 'rgba(37, 99, 235, 0.15)');
    vpRect.setAttribute('stroke', '#2563eb');
    vpRect.setAttribute('stroke-width', '36');
    vpRect.setAttribute('rx', '20');
    this.minimapSvg.appendChild(vpRect);
    this.minimapRect = vpRect;
  }

  private bindEvents(): void {
    // Sidebar toggle tab
    const btnSidebar = this.container.querySelector('#btn-toggle-sidebar') as HTMLElement | null;
    btnSidebar?.addEventListener('click', () => {
      this.sidebarCollapsed = !this.sidebarCollapsed;
      const sb = this.container.querySelector('#wan-sidebar');
      sb?.classList.toggle('collapsed', this.sidebarCollapsed);
      if (btnSidebar) {
        btnSidebar.title = this.sidebarCollapsed
          ? 'Mở rộng bảng điều khiển'
          : 'Thu gọn bảng điều khiển';
        btnSidebar.setAttribute('aria-expanded', String(!this.sidebarCollapsed));
      }
    });

    // Sidebar tabs
    const tabBtns = this.container.querySelectorAll('.wan-tab-btn');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as 'legend' | 'stations' | 'stats';
        this.activeSidebarTab = tab;
        tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
        this.renderSidebarContent();
      });
    });

    // Region bar pills
    const regionBtns = this.container.querySelectorAll('.wan-region-bar .wan-region-pill[data-region]');
    regionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const regId = (btn as HTMLElement).dataset.region as RegionId;
        if (regId) {
          this.selectRegion(regId, true);
        }
      });
    });

    // Nút Băng thông dự án
    this.container.querySelector('#btn-open-bangthong')?.addEventListener('click', () => {
      this.bangThongModal.open();
    });

    // Nhóm dự án Tabs (WAN, An toàn an ninh thông tin, Trung tâm RMCC)
    const projectTabs = this.container.querySelectorAll('.wan-project-tab');
    projectTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const proj = (tab as HTMLElement).dataset.project as 'wan' | 'atantt' | 'rmcc';
        if (!proj) return;
        this.activeProjectGroup = proj;
        projectTabs.forEach((t) => t.classList.toggle('active', t === tab));

        // Hiện pane tương ứng và ẩn các pane khác
        const panes = this.container.querySelectorAll('.wan-project-pane');
        panes.forEach((pane) => {
          const isTarget = pane.id === `pane-project-${proj}`;
          (pane as HTMLElement).style.display = isTarget ? 'flex' : 'none';
        });

        const extraPanes = this.container.querySelectorAll('.wan-extra-pane');
        extraPanes.forEach((pane) => {
          const isTarget = pane.id === `pane-extra-${proj}`;
          (pane as HTMLElement).style.display = isTarget ? 'flex' : 'none';
        });

        if (proj === 'atantt') {
          this.showToast('Đang xem: Nhóm dự án An toàn an ninh thông tin');
        } else if (proj === 'rmcc') {
          this.showToast('Đang xem: Nhóm dự án Trung tâm RMCC');
        } else {
          this.showToast('Đang xem: Nhóm dự án mạng WAN');
        }
      });
    });

    // Subnav items (Tiến độ cấp 3, Tiến độ thực tế, Triển khai thực tế, Góp ý thảo luận cho từng nhóm dự án)
    const subnavItems = this.container.querySelectorAll('.wan-subnav-item');
    subnavItems.forEach((btn) => {
      btn.addEventListener('click', () => {
        const subnav = (btn as HTMLElement).dataset.subnav;
        const parentGroup = btn.closest('.wan-subnav-group');

        if (subnav === 'actual-progress') {
          void this.toggleActualProgressMode();
          return;
        }

        parentGroup?.querySelectorAll('.wan-subnav-item').forEach((b) => {
          if ((b as HTMLElement).dataset.subnav !== 'actual-progress') {
            b.classList.toggle('active', b === btn);
          } else {
            b.classList.toggle('active', this.actualProgressMode);
          }
        });

        if (subnav === 'progress-tier3') {
          this.ganttModal.open('BQLDA');
        } else if (subnav === 'deployment') {
          this.wanReport.open();
        } else if (subnav === 'discussion') {
          this.showToast('Kênh góp ý thảo luận dự án mạng WAN đang mở.');
        } else if (subnav === 'atantt-progress') {
          this.showToast('Dự án An toàn an ninh thông tin: Tiến độ cấp 3 đang được BQLDA đồng bộ.');
        } else if (subnav === 'atantt-actual-progress') {
          this.showToast('Dự án An toàn an ninh thông tin: Tiến độ thực tế đang được BQLDA đồng bộ.');
        } else if (subnav === 'atantt-deployment') {
          this.atttReport.open();
        } else if (subnav === 'atantt-discussion') {
          this.showToast('Kênh góp ý thảo luận dự án An toàn an ninh thông tin.');
        } else if (subnav === 'rmcc-progress') {
          this.showToast('Dự án Trung tâm RMCC: Tiến độ cấp 3 đang được BQLDA đồng bộ.');
        } else if (subnav === 'rmcc-actual-progress') {
          this.showToast('Dự án Trung tâm RMCC: Tiến độ thực tế đang được BQLDA đồng bộ.');
        } else if (subnav === 'rmcc-deployment') {
          this.rmccReport.open();
        } else if (subnav === 'rmcc-discussion') {
          this.showToast('Kênh góp ý thảo luận dự án Trung tâm RMCC.');
        }
      });
    });

    // Các nút nhóm Chủ trương đầu tư, Báo cáo NCKH, Hàng hoá thiết bị (cho 3 dự án)
    const extraBtns = this.container.querySelectorAll('.wan-extra-btn');
    extraBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = (btn as HTMLElement).dataset.action;
        const project = (btn as HTMLElement).dataset.project || this.activeProjectGroup;
        const projName =
          project === 'atantt'
            ? 'Dự án An toàn an ninh thông tin'
            : project === 'rmcc'
              ? 'Dự án Trung tâm RMCC'
              : 'Dự án mạng WAN';

        if (action === 'chutruong') {
          this.showToast(`${projName}: Đang cập nhật Chủ trương đầu tư.`);
        } else if (action === 'nckh') {
          this.showToast(`${projName}: Đang cập nhật Báo cáo nghiên cứu khả thi.`);
        } else if (action === 'hanghoa') {
          this.showToast(`${projName}: Đang cập nhật danh mục Hàng hoá thiết bị.`);
        }
      });
    });

    // Zoom và View buttons
    this.container.querySelector('#btn-zoom-in')?.addEventListener('click', () => {
      this.zoomByFactor(1.25);
    });
    this.container.querySelector('#btn-zoom-out')?.addEventListener('click', () => {
      this.zoomByFactor(0.8);
    });
    this.container.querySelector('#btn-zoom-fit')?.addEventListener('click', () => {
      this.selectRegion('all', true);
    });
    this.container.querySelector('#btn-zoom-100')?.addEventListener('click', () => {
      const rect = this.canvasWrapper.getBoundingClientRect();
      const centerDiagX = (rect.width / 2 - this.viewport.x) / this.viewport.scale;
      const centerDiagY = (rect.height / 2 - this.viewport.y) / this.viewport.scale;
      this.animateViewport({
        scale: 1,
        x: rect.width / 2 - centerDiagX,
        y: rect.height / 2 - centerDiagY,
      });
    });

    const btnGrid = this.container.querySelector('#btn-toggle-grid');
    btnGrid?.addEventListener('click', () => {
      this.showGrid = !this.showGrid;
      btnGrid.classList.toggle('active', this.showGrid);
      this.applyVisualState();
    });

    const btnBoundaries = this.container.querySelector('#btn-toggle-boundaries');
    btnBoundaries?.addEventListener('click', () => {
      this.showBoundaries = !this.showBoundaries;
      btnBoundaries.classList.toggle('active', this.showBoundaries);
      this.applyVisualState();
    });

    const btnLabels = this.container.querySelector('#btn-toggle-labels');
    btnLabels?.addEventListener('click', () => {
      this.showEdgeLabels = !this.showEdgeLabels;
      btnLabels.classList.toggle('active', this.showEdgeLabels);
      this.applyVisualState();
    });

    this.container.querySelector('#btn-export-svg')?.addEventListener('click', () => {
      this.exportSvg();
    });
    this.container.querySelector('#btn-export-png')?.addEventListener('click', () => {
      this.exportPng();
    });
    this.container.querySelector('#btn-export-excel')?.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = '/infor.xlsx';
      a.download = 'infor.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });

    // Global search input
    const searchInput = this.container.querySelector('#wan-global-search') as HTMLInputElement;
    const clearSearchBtn = this.container.querySelector('#btn-clear-search') as HTMLElement;
    const dropdown = this.container.querySelector('#wan-search-dropdown') as HTMLElement;

    searchInput.addEventListener('input', () => {
      this.globalSearchQuery = searchInput.value.trim();
      clearSearchBtn.classList.toggle('hidden', !this.globalSearchQuery);
      this.renderSearchDropdown(dropdown, this.globalSearchQuery);
      this.applyVisualState();
    });

    searchInput.addEventListener('focus', () => {
      if (this.globalSearchQuery) {
        this.renderSearchDropdown(dropdown, this.globalSearchQuery);
      }
    });

    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      this.globalSearchQuery = '';
      clearSearchBtn.classList.add('hidden');
      dropdown.classList.add('hidden');
      this.applyVisualState();
    });

    document.addEventListener('click', (e) => {
      if (!searchInput.parentElement?.contains(e.target as Node)) {
        dropdown.classList.add('hidden');
      }
    });

    // Canvas Mouse Pan và Wheel Zoom
    this.canvasWrapper.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        const rect = this.canvasWrapper.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const delta = -e.deltaY;
        const factor = Math.pow(1.0015, delta);
        const newScale = Math.min(3.5, Math.max(0.08, this.viewport.scale * factor));

        const diagX = (mouseX - this.viewport.x) / this.viewport.scale;
        const diagY = (mouseY - this.viewport.y) / this.viewport.scale;

        this.viewport.scale = newScale;
        this.viewport.x = mouseX - diagX * newScale;
        this.viewport.y = mouseY - diagY * newScale;
        this.updateViewportTransform();
      },
      { passive: false }
    );

    // Hỗ trợ cảm ứng hai ngón phóng to/thu nhỏ (Pinch-to-zoom) trên điện thoại và tablet
    let initialPinchDist = 0;
    let initialPinchScale = 1;

    this.canvasWrapper.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        if (e.touches.length === 2) {
          e.preventDefault();
          const t1 = e.touches[0];
          const t2 = e.touches[1];
          initialPinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
          initialPinchScale = this.viewport.scale;
        }
      },
      { passive: false }
    );

    this.canvasWrapper.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (e.touches.length === 2 && initialPinchDist > 0) {
          e.preventDefault();
          const t1 = e.touches[0];
          const t2 = e.touches[1];
          const currentDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
          const rect = this.canvasWrapper.getBoundingClientRect();
          const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
          const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

          const ratio = currentDist / initialPinchDist;
          const newScale = Math.min(3.5, Math.max(0.08, initialPinchScale * ratio));

          const diagX = (midX - this.viewport.x) / this.viewport.scale;
          const diagY = (midY - this.viewport.y) / this.viewport.scale;

          this.viewport.scale = newScale;
          this.viewport.x = midX - diagX * newScale;
          this.viewport.y = midY - diagY * newScale;
          this.updateViewportTransform();
        }
      },
      { passive: false }
    );

    this.canvasWrapper.addEventListener('touchend', (e: TouchEvent) => {
      if (e.touches.length < 2) {
        initialPinchDist = 0;
      }
    });

    this.canvasWrapper.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('#wan-minimap-card')) return;
      this.isPanning = true;
      this.panStartX = e.clientX - this.viewport.x;
      this.panStartY = e.clientY - this.viewport.y;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.canvasWrapper.classList.add('grabbing');
    });

    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (this.isPanning) {
        this.viewport.x = e.clientX - this.panStartX;
        this.viewport.y = e.clientY - this.panStartY;
        this.updateViewportTransform();
        this.tooltipEl.classList.add('hidden');
        return;
      }

      // Check hover over SVG element
      const targetEl = (e.target as Element | null)?.closest?.('.wan-element') as SVGGElement | null;
      if (targetEl && this.canvasWrapper.contains(targetEl)) {
        const id = targetEl.dataset.id || '';
        this.showTooltip(id, e.clientX, e.clientY);
      } else {
        this.tooltipEl.classList.add('hidden');
      }
    });

    window.addEventListener('pointerup', (e: PointerEvent) => {
      if (!this.isPanning) return;
      this.isPanning = false;
      this.canvasWrapper.classList.remove('grabbing');

      const movedDist = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
      if (movedDist < 5) {
        // Trên mobile, chạm vào nền canvas sẽ tự động thu gọn sidebar để xem bản vẽ
        if (window.innerWidth <= 768 && !this.sidebarCollapsed) {
          this.sidebarCollapsed = true;
          this.container.querySelector('#wan-sidebar')?.classList.add('collapsed');
          const btnSidebar = this.container.querySelector('#btn-toggle-sidebar');
          btnSidebar?.setAttribute('title', 'Mở rộng bảng điều khiển');
        }

        const targetEl = (e.target as Element | null)?.closest?.('.wan-element') as SVGGElement | null;
        if (targetEl) {
          const id = targetEl.dataset.id || null;
          this.selectElement(id);
        } else if ((e.target as Element | null)?.closest?.('#wan-diagram-svg')) {
          this.selectElement(null);
        }
      }
    });

    // Double click to zoom in on clicked element
    this.canvasWrapper.addEventListener('dblclick', (e: MouseEvent) => {
      const targetEl = (e.target as Element | null)?.closest?.('.wan-element') as SVGGElement | null;
      if (targetEl && targetEl.dataset.id) {
        this.focusOnElement(targetEl.dataset.id);
      }
    });

    // Minimap click/drag navigation
    let minimapDragging = false;
    const jumpFromMinimap = (e: PointerEvent) => {
      const rect = this.minimapSvg.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      const diagX = DIAGRAM_BOUNDS.minX + relX * DIAGRAM_BOUNDS.width;
      const diagY = DIAGRAM_BOUNDS.minY + relY * DIAGRAM_BOUNDS.height;

      const wrapRect = this.canvasWrapper.getBoundingClientRect();
      this.viewport.x = wrapRect.width / 2 - diagX * this.viewport.scale;
      this.viewport.y = wrapRect.height / 2 - diagY * this.viewport.scale;
      this.updateViewportTransform();
    };

    this.minimapSvg.addEventListener('pointerdown', (e: PointerEvent) => {
      e.stopPropagation();
      minimapDragging = true;
      jumpFromMinimap(e);
    });
    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (minimapDragging) jumpFromMinimap(e);
    });
    window.addEventListener('pointerup', () => {
      minimapDragging = false;
    });

    const btnMinimap = this.container.querySelector('#btn-close-minimap');
    btnMinimap?.addEventListener('click', () => {
      this.showMinimap = !this.showMinimap;
      this.minimapSvg.classList.toggle('hidden', !this.showMinimap);
      btnMinimap.textContent = this.showMinimap ? '–' : '+';
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        if (e.key === 'Escape') {
          (document.activeElement as HTMLElement).blur();
        }
        return;
      }
      if (e.key === '=' || e.key === '+') {
        this.zoomByFactor(1.2);
      } else if (e.key === '-') {
        this.zoomByFactor(0.82);
      } else if (e.key === 'f' || e.key === 'F') {
        this.selectRegion('all', true);
      } else if (e.key === '0') {
        const rect = this.canvasWrapper.getBoundingClientRect();
        this.animateViewport({
          scale: 1,
          x: rect.width / 2 - 2800,
          y: rect.height / 2 - 1800,
        });
      } else if (e.key === 'Escape') {
        if (this.visitModalOverlay) {
          this.closeVisitStatsModal();
          return;
        }
        this.selectElement(null);
        this.isolatedCategory = null;
        if (this.actualProgressMode) {
          this.setActualProgressMode(false);
        }
        this.applyVisualState();
        this.renderSidebarContent();
      }
    });

    // Lắng nghe thay đổi quyền Quản trị viên để cập nhật tức thì khả năng chỉnh sửa khung thông tin
    window.addEventListener('wan:auth-changed', () => {
      this.renderInspector();
    });
  }

  private renderSearchDropdown(dropdown: HTMLElement, query: string): void {
    if (!query) {
      dropdown.classList.add('hidden');
      return;
    }

    const q = query.toLowerCase();
    const matches: { id: string; title: string; subtitle: string; badge: string; color: string }[] = [];

    for (const s of STATIONS) {
      if (s.name.toLowerCase().includes(q)) {
        matches.push({
          id: s.id,
          title: s.name,
          subtitle: `${REGION_LABELS[s.region]} • Tọa độ (${Math.round(s.x)}, ${Math.round(s.y)})`,
          badge: s.type,
          color: '#1d4ed8',
        });
      }
    }

    for (const v of this.vertices) {
      if (v.category === 'station' || v.category === 'legend' || !v.plainText) continue;
      if (v.plainText.toLowerCase().includes(q)) {
        matches.push({
          id: v.id,
          title: v.plainText,
          subtitle: `${CATEGORY_LABELS[v.category] || v.category} • (${Math.round(v.x)}, ${Math.round(v.y)})`,
          badge: 'Thiết bị',
          color: v.strokeColor !== 'none' && v.strokeColor !== '#000000' ? v.strokeColor : '#0f766e',
        });
      }
    }

    for (const e of this.edges) {
      if (!e.labelPlainText) continue;
      if (e.labelPlainText.toLowerCase().includes(q)) {
        matches.push({
          id: e.id,
          title: e.labelPlainText,
          subtitle: `${CATEGORY_LABELS[e.category] || e.category}`,
          badge: 'Tuyến cáp',
          color: e.strokeColor,
        });
      }
    }

    const topMatches = matches.slice(0, 14);
    if (topMatches.length === 0) {
      dropdown.innerHTML = `<div class="wan-search-empty">Không tìm thấy trạm hoặc thiết bị khớp với "${escapeHtml(query)}"</div>`;
      dropdown.classList.remove('hidden');
      return;
    }

    dropdown.innerHTML = topMatches
      .map(
        (m) => `
      <div class="wan-search-item" data-id="${escapeHtml(m.id)}">
        <span class="wan-search-badge" style="background:${escapeHtml(m.color)}18;color:${escapeHtml(m.color)};border:1px solid ${escapeHtml(m.color)}44">${escapeHtml(m.badge)}</span>
        <div class="wan-search-item-main">
          <div class="wan-search-item-title">${escapeHtml(m.title)}</div>
          <div class="wan-search-item-sub">${escapeHtml(m.subtitle)}</div>
        </div>
      </div>
    `
      )
      .join('');
    dropdown.classList.remove('hidden');

    dropdown.querySelectorAll('.wan-search-item').forEach((item) => {
      item.addEventListener('click', () => {
        const id = (item as HTMLElement).dataset.id || '';
        dropdown.classList.add('hidden');
        this.selectElement(id);
        this.focusOnElement(id);
      });
    });
  }

  private renderSidebarContent(): void {
    const body = this.container.querySelector('#wan-sidebar-body') as HTMLElement;
    if (!body) return;

    if (this.activeSidebarTab === 'legend') {
      const counts = new Map<string, number>();
      for (const v of this.vertices) {
        counts.set(v.category, (counts.get(v.category) || 0) + 1);
      }
      for (const e of this.edges) {
        counts.set(e.category, (counts.get(e.category) || 0) + 1);
      }

      const deviceMetas = CATEGORY_META.filter((m) => m.group === 'device');
      const cableMetas = CATEGORY_META.filter((m) => m.group === 'cable');

      body.innerHTML = `
        <div class="wan-legend-section">
          <div class="wan-section-header">
            <span>GHI CHÚ THIẾT BỊ TRUYỀN DẪN</span>
            ${this.isolatedCategory
          ? `<button id="btn-reset-isolate" class="wan-link-btn">Hiện tất cả</button>`
          : ''
        }
          </div>
          <p class="wan-section-desc">Nhấn vào từng loại thiết bị hoặc tuyến cáp để làm nổi bật (lọc) trên sơ đồ:</p>
          <div class="wan-legend-list">
            ${deviceMetas
          .map((m) => {
            const count = counts.get(m.id) || 0;
            const isIsolated = this.isolatedCategory === m.id;
            const isDimmed = this.isolatedCategory !== null && !isIsolated;
            return `
                  <div class="wan-legend-row ${isIsolated ? 'active' : ''} ${isDimmed ? 'dimmed' : ''}" data-cat="${m.id}">
                    <span class="wan-swatch wan-swatch-${m.swatchShape}" style="background:${m.swatchFill};border-color:${m.swatchStroke}">
                      ${m.id === 'otn-evnict' || m.id === 'otn-genco2' ? 'OTN' : ''}
                    </span>
                    <span class="wan-legend-label">${m.label}</span>
                    <span class="wan-legend-count">${count}</span>
                  </div>
                `;
          })
          .join('')}
          </div>
        </div>

        <div class="wan-legend-section">
          <div class="wan-section-header">
            <span>ĐƠN VỊ VẬN HÀNH CÁP QUANG</span>
          </div>
          <div class="wan-legend-list">
            ${cableMetas
          .map((m) => {
            const count = counts.get(m.id) || 0;
            const isIsolated = this.isolatedCategory === m.id;
            const isDimmed = this.isolatedCategory !== null && !isIsolated;
            return `
                  <div class="wan-legend-row ${isIsolated ? 'active' : ''} ${isDimmed ? 'dimmed' : ''}" data-cat="${m.id}">
                    <span class="wan-swatch-line" style="background:${m.swatchStroke}"></span>
                    <span class="wan-legend-label">${m.label}</span>
                    <span class="wan-legend-count">${count}</span>
                  </div>
                `;
          })
          .join('')}
          </div>
        </div>
      `;

      body.querySelector('#btn-reset-isolate')?.addEventListener('click', () => {
        this.isolatedCategory = null;
        this.applyVisualState();
        this.renderSidebarContent();
      });

      body.querySelectorAll('.wan-legend-row').forEach((row) => {
        row.addEventListener('click', () => {
          const cat = (row as HTMLElement).dataset.cat || '';
          this.isolatedCategory = this.isolatedCategory === cat ? null : cat;
          this.applyVisualState();
          this.renderSidebarContent();
        });
      });
    } else if (this.activeSidebarTab === 'stations') {
      const filteredStations = STATIONS.filter((s) => {
        if (this.activeRegion !== 'all' && this.activeRegion !== 'legend' && s.region !== this.activeRegion) {
          return false;
        }
        if (this.stationTypeFilter !== 'ALL' && s.type !== this.stationTypeFilter) {
          return false;
        }
        if (
          this.stationSearchQuery &&
          !s.name.toLowerCase().includes(this.stationSearchQuery.toLowerCase())
        ) {
          return false;
        }
        return true;
      });

      body.innerHTML = `
        <div class="wan-station-filters">
          <input
            id="wan-station-filter-input"
            type="text"
            class="wan-sidebar-input"
            placeholder="Lọc nhanh tên trạm / nhà máy..."
            value="${this.stationSearchQuery}"
          />
          <div class="wan-type-chips">
            ${[
          ['ALL', 'Tất cả'],
          ['500kV', '500kV'],
          ['220kV', '220kV'],
          ['110kV', '110kV'],
          ['PowerPlant', 'Nhà máy điện'],
          ['DispatchCenter', 'A2 / A3'],
          ['Office', 'Văn phòng'],
        ]
          .map(
            ([val, lbl]) => `
              <button class="wan-chip ${this.stationTypeFilter === val ? 'active' : ''}" data-type="${val}">
                ${lbl}
              </button>
            `
          )
          .join('')}
          </div>
        </div>
        <div class="wan-station-list">
          ${filteredStations
          .map(
            (s) => `
            <div class="wan-station-card ${this.selectedId === s.id ? 'selected' : ''}" data-id="${s.id}">
              <div class="wan-station-card-top">
                <span class="wan-station-name">${s.name}</span>
                <span class="wan-station-badge type-${s.type}">${s.type === 'PowerPlant' ? 'NMĐ' : s.type === 'DispatchCenter' ? 'ĐĐ' : s.type === 'Office' ? 'VP' : s.type}</span>
              </div>
              <div class="wan-station-meta">
                <span>${REGION_LABELS[s.region]}</span>
                <span>(${Math.round(s.x)}, ${Math.round(s.y)})</span>
              </div>
            </div>
          `
          )
          .join('')}
        </div>
      `;

      const input = body.querySelector('#wan-station-filter-input') as HTMLInputElement;
      input?.addEventListener('input', () => {
        this.stationSearchQuery = input.value;
        const pos = input.selectionStart || 0;
        this.renderSidebarContent();
        const newInput = body.querySelector('#wan-station-filter-input') as HTMLInputElement;
        if (newInput) {
          newInput.focus();
          newInput.setSelectionRange(pos, pos);
        }
      });

      body.querySelectorAll('.wan-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          this.stationTypeFilter = (chip as HTMLElement).dataset.type || 'ALL';
          this.renderSidebarContent();
        });
      });

      body.querySelectorAll('.wan-station-card').forEach((card) => {
        card.addEventListener('click', () => {
          const id = (card as HTMLElement).dataset.id || '';
          this.selectElement(id);
          this.focusOnElement(id);
        });
      });
    } else {
      // Statistics tab
      const mplsOtCount = this.vertices.filter((v) => v.category === 'mpls-ot').length;
      const mplsItCount = this.vertices.filter((v) => v.category === 'mpls-it').length;
      const otnEvnCount = this.vertices.filter((v) => v.category === 'otn-evnict').length;
      const otnGencoCount = this.vertices.filter((v) => v.category === 'otn-genco2').length;
      const gencoSdhCount = this.vertices.filter((v) => v.category === 'genco2-sdh').length;
      const evnSdhCount = this.vertices.filter(
        (v) => v.category === 'evnict-sdh' || v.category === 'evnict-managed'
      ).length;

      body.innerHTML = `
        <div class="wan-stats-grid">
          <div class="wan-stat-card">
            <div class="wan-stat-val">${STATIONS.length}</div>
            <div class="wan-stat-lbl">Trạm / Nhà máy / VP</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val">${this.edges.length}</div>
            <div class="wan-stat-lbl">Tuyến truyền dẫn</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val" style="color:#ea700d">${mplsOtCount}</div>
            <div class="wan-stat-lbl">MPLS-TP (OT)</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val" style="color:#16a34a">${mplsItCount}</div>
            <div class="wan-stat-lbl">MPLS-TP (IT)</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val" style="color:#0284c7">${otnEvnCount}</div>
            <div class="wan-stat-lbl">OTN / DWDM EVNICT</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val" style="color:#ea580c">${otnGencoCount}</div>
            <div class="wan-stat-lbl">OTN mới GENCO2</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val">${gencoSdhCount}</div>
            <div class="wan-stat-lbl">TB Truyền dẫn GENCO2</div>
          </div>
          <div class="wan-stat-card">
            <div class="wan-stat-val">${evnSdhCount}</div>
            <div class="wan-stat-lbl">TB Truyền dẫn EVNICT</div>
          </div>
        </div>

        <div class="wan-legend-section">
          <div class="wan-section-header">
            <span>PHÂN BỐ TRẠM THEO KHU VỰC</span>
          </div>
          <div class="wan-region-stat-list">
            ${(['north', 'north-central', 'central', 'south-central', 'south'] as RegionId[])
          .map((rId) => {
            const count = STATIONS.filter((s) => s.region === rId).length;
            return `
                  <div class="wan-region-stat-row" data-region="${rId}">
                    <span>${REGION_LABELS[rId]}</span>
                    <strong>${count} trạm</strong>
                  </div>
                `;
          })
          .join('')}
          </div>
        </div>
      `;

      body.querySelectorAll('.wan-region-stat-row').forEach((row) => {
        row.addEventListener('click', () => {
          const rId = (row as HTMLElement).dataset.region as RegionId;
          this.selectRegion(rId, true);
        });
      });
    }
  }

  private async refreshInforSchedule(): Promise<void> {
    try {
      let items: any[] = [];
      const res = await fetch('/api/infor', { headers: { 'Cache-Control': 'no-cache' } }).catch(() => null);
      if (res && res.ok) {
        items = await res.json();
      } else {
        const fallbackRes = await fetch('/data/infor.json', { headers: { 'Cache-Control': 'no-cache' } }).catch(() => null);
        if (fallbackRes && fallbackRes.ok) {
          items = await fallbackRes.json();
        }
      }
      if (Array.isArray(items) && items.length > 0) {
        const itemMap = new Map<string, any>();
        for (const it of items) {
          if (it && it.id !== undefined) itemMap.set(String(it.id), it);
        }
        for (const v of this.vertices) {
          const it = itemMap.get(String(v.id));
          if (it) {
            v.startDate = it.start !== undefined ? String(it.start || '') : '';
            v.endDate = it.end !== undefined ? String(it.end || '') : '';
          }
        }
      }
    } catch { }
  }

  private getTodayVnDisplay(): string {
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date());
    } catch {
      const now = new Date();
      return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    }
  }

  private formatDateVn(raw?: string): string {
    if (!raw) return '';
    const s = String(raw).trim();
    const mYmd = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
    if (mYmd) {
      return `${mYmd[3].padStart(2, '0')}/${mYmd[2].padStart(2, '0')}/${mYmd[1]}`;
    }
    return s;
  }

  private parseScheduleTimestamp(raw: string | undefined, isEnd: boolean): number | null {
    if (!raw) return null;
    const s = String(raw).trim();
    if (!s) return null;

    let y = 0;
    let mo = 0;
    let d = 0;
    let hh: number | null = null;
    let mm = 0;
    let ss = 0;

    const mYmd = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    const mDmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);

    if (mYmd) {
      y = parseInt(mYmd[1], 10);
      mo = parseInt(mYmd[2], 10);
      d = parseInt(mYmd[3], 10);
      if (mYmd[4] !== undefined) {
        hh = parseInt(mYmd[4], 10);
        mm = parseInt(mYmd[5], 10);
        ss = mYmd[6] !== undefined ? parseInt(mYmd[6], 10) : 0;
      }
    } else if (mDmy) {
      d = parseInt(mDmy[1], 10);
      mo = parseInt(mDmy[2], 10);
      y = parseInt(mDmy[3], 10);
      if (mDmy[4] !== undefined) {
        hh = parseInt(mDmy[4], 10);
        mm = parseInt(mDmy[5], 10);
        ss = mDmy[6] !== undefined ? parseInt(mDmy[6], 10) : 0;
      }
    } else {
      const parsed = Date.parse(s);
      return Number.isNaN(parsed) ? null : parsed;
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    const timePart =
      hh !== null
        ? `${pad(hh)}:${pad(mm)}:${pad(ss)}${isEnd ? '.999' : '.000'}`
        : isEnd
          ? '23:59:59.999'
          : '00:00:00.000';
    const ts = Date.parse(`${y}-${pad(mo)}-${pad(d)}T${timePart}+07:00`);
    return Number.isNaN(ts) ? null : ts;
  }

  private isVertexInActualProgress(v: WanVertex, nowTs: number): boolean {
    if (!v.startDate || !v.endDate) return false;
    const startTs = this.parseScheduleTimestamp(v.startDate, false);
    const endTs = this.parseScheduleTimestamp(v.endDate, true);
    if (startTs === null || endTs === null) return false;
    return startTs <= nowTs && nowTs <= endTs;
  }

  private async toggleActualProgressMode(): Promise<void> {
    if (this.actualProgressMode) {
      this.setActualProgressMode(false);
      this.showToast('Đã tắt chế độ hiển thị Tiến độ thực tế theo văn bản 824/CV-ENSO.');
      return;
    }

    await this.refreshInforSchedule();
    this.setActualProgressMode(true);
  }

  private setActualProgressMode(enabled: boolean): void {
    this.actualProgressMode = enabled;
    const btn = this.container.querySelector('#btn-wan-actual-progress');
    if (btn) {
      btn.classList.toggle('active', enabled);
      btn.classList.toggle('is-live-progress', enabled);
    }

    if (enabled) {
      this.recomputeActualProgress(true);
    } else {
      this.activeProgressIds.clear();
      this.activeProgressNodes = [];
      const bar = this.container.querySelector('#wan-actual-progress-bar');
      if (bar) {
        bar.classList.add('hidden');
        bar.innerHTML = '';
      }
      this.applyVisualState();
    }
  }

  private recomputeActualProgress(autoFit: boolean): void {
    const nowTs = Date.now();
    const matched: WanVertex[] = [];
    this.activeProgressIds.clear();

    for (const v of this.vertices) {
      if (this.isVertexInActualProgress(v, nowTs)) {
        this.activeProgressIds.add(v.id);
        matched.push(v);
      }
    }

    this.activeProgressNodes = matched;
    this.renderActualProgressBar();
    this.applyVisualState();

    const todayLabel = this.getTodayVnDisplay();
    if (matched.length > 0) {
      this.showToast(`Tiến độ thực tế theo văn bản 824/CV-ENSO (${todayLabel}): Có ${matched.length} nút đang triển khai (Start ≤ hôm nay ≤ End).`);
      if (autoFit) {
        this.fitToActiveProgressNodes();
      }
    } else {
      this.showToast(`Tiến độ thực tế theo văn bản 824/CV-ENSO (${todayLabel}): Không có nút nào nằm trong khoảng Start – End.`);
    }
  }

  private renderActualProgressBar(): void {
    const bar = this.container.querySelector('#wan-actual-progress-bar') as HTMLElement | null;
    if (!bar) return;

    if (!this.actualProgressMode) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    bar.classList.remove('hidden');
    const todayLabel = this.getTodayVnDisplay();
    const nodes = this.activeProgressNodes;

    const chipsHtml =
      nodes.length > 0
        ? nodes
          .map((v) => {
            const name = (v.plainText || CATEGORY_LABELS[v.category] || `Nút #${v.id}`)
              .replace(/\s+/g, ' ')
              .trim();
            const rangeLabel = `${this.formatDateVn(v.startDate)} → ${this.formatDateVn(v.endDate)}`;
            const isSelected = this.selectedId === v.id;
            return `
                <button
                  class="wan-progress-node-chip ${isSelected ? 'active' : ''}"
                  data-node-id="${escapeHtml(v.id)}"
                  title="${escapeHtml(name)} (${escapeHtml(rangeLabel)})"
                >
                  <span class="wan-progress-node-dot"></span>
                  <span class="wan-progress-node-name">${escapeHtml(name)}</span>
                </button>
              `;
          })
          .join('')
        : `<span class="wan-progress-empty">Không có nút nào đang triển khai trong ngày ${escapeHtml(todayLabel)} (Start ≤ hôm nay ≤ End).</span>`;

    bar.innerHTML = `
      <div class="wan-progress-bar-meta">
        <span class="wan-progress-live-dot"></span>
        <span class="wan-progress-bar-title">Tiến độ thực tế theo văn bản 824/CV-ENSO (${escapeHtml(todayLabel)}):</span>
        <span class="wan-progress-count-badge">${nodes.length} nút</span>
      </div>
      <div class="wan-progress-nodes-row" id="wan-progress-nodes-row">
        ${chipsHtml}
      </div>
      <div class="wan-progress-bar-actions">
        ${nodes.length > 0
        ? `<button class="wan-progress-action-btn" id="btn-progress-fit-all" title="Phóng tới toàn bộ các nút đang sáng">Xem tất cả</button>`
        : ''
      }
        <button class="wan-progress-close-btn" id="btn-progress-close" title="Tắt chế độ Tiến độ thực tế (Esc)">&times;</button>
      </div>
    `;

    bar.querySelectorAll('.wan-progress-node-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const nodeId = (chip as HTMLElement).dataset.nodeId;
        if (!nodeId) return;
        this.selectElement(nodeId);
        this.focusOnElement(nodeId);
      });
    });

    bar.querySelector('#btn-progress-fit-all')?.addEventListener('click', () => {
      this.fitToActiveProgressNodes();
    });

    bar.querySelector('#btn-progress-close')?.addEventListener('click', () => {
      this.setActualProgressMode(false);
    });
  }

  private fitToActiveProgressNodes(): void {
    const nodes = this.activeProgressNodes;
    if (nodes.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const v of nodes) {
      minX = Math.min(minX, v.x);
      minY = Math.min(minY, v.y);
      maxX = Math.max(maxX, v.x + v.width);
      maxY = Math.max(maxY, v.y + v.height);
    }

    const pad = 320;
    this.zoomToBounds(
      {
        x: Math.max(100, minX - pad),
        y: Math.max(100, minY - pad),
        w: Math.max(600, maxX - minX + pad * 2),
        h: Math.max(450, maxY - minY + pad * 2),
      },
      true
    );
  }

  private updateMinimapProgressMarkers(): void {
    if (!this.minimapProgressLayer) return;
    this.minimapProgressLayer.innerHTML = '';
    if (!this.actualProgressMode || this.activeProgressNodes.length === 0) return;

    const ns = 'http://www.w3.org/2000/svg';
    for (const v of this.activeProgressNodes) {
      const cx = v.x + v.width / 2;
      const cy = v.y + v.height / 2;

      const pulseRing = document.createElementNS(ns, 'circle');
      pulseRing.setAttribute('cx', String(cx));
      pulseRing.setAttribute('cy', String(cy));
      pulseRing.setAttribute('r', '105');
      pulseRing.setAttribute('class', 'wan-minimap-progress-ring');
      this.minimapProgressLayer.appendChild(pulseRing);

      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', '52');
      dot.setAttribute('class', 'wan-minimap-progress-dot');
      this.minimapProgressLayer.appendChild(dot);
    }
  }

  private applyVisualState(): void {
    // 1. Grid
    const gridEl = this.svgElement.querySelector('#wan-grid-overlay') as SVGElement | null;
    if (gridEl) {
      gridEl.style.display = this.showGrid ? 'block' : 'none';
    }

    // 2. Boundaries
    for (const b of this.boundaryElements) {
      b.style.display = this.showBoundaries ? 'block' : 'none';
    }

    // 3. Edge labels
    for (const lbl of this.edgeLabelElements) {
      lbl.style.display = this.showEdgeLabels ? 'block' : 'none';
    }

    // 4. Category isolation, search query, actual progress lighting, and selection
    const q = this.globalSearchQuery.toLowerCase();
    const svgNs = 'http://www.w3.org/2000/svg';

    for (const [id, domEl] of this.elementDomMap.entries()) {
      const v = this.vertexMap.get(id);
      const e = this.edgeMap.get(id);
      const cat = v ? v.category : e ? e.category : '';
      const text = (v ? v.plainText : e ? e.labelPlainText : '').toLowerCase();

      const isSelected = this.selectedId === id;
      domEl.classList.toggle('is-selected', isSelected);

      let isDimmed = false;
      let isHighlighted = false;

      if (this.isolatedCategory) {
        if (cat === this.isolatedCategory) {
          isHighlighted = true;
        } else if (cat !== 'frame' && cat !== 'station' && cat !== 'boundary') {
          isDimmed = true;
        }
      }

      if (q) {
        if (text && text.includes(q)) {
          isHighlighted = true;
          isDimmed = false;
        } else if (cat !== 'frame' && cat !== 'boundary') {
          isDimmed = true;
        }
      }

      const isProgressActive = this.actualProgressMode && this.activeProgressIds.has(id);
      const isProgressDimmed =
        this.actualProgressMode &&
        !isProgressActive &&
        !isSelected &&
        cat !== 'frame' &&
        cat !== 'boundary' &&
        cat !== 'legend';

      domEl.classList.toggle('is-progress-active', isProgressActive);
      domEl.classList.toggle('is-progress-dimmed', isProgressDimmed);

      // Tạo / gỡ vòng sáng nổi bật trực tiếp trên các nút đang triển khai
      const existingHalo = domEl.querySelector('.wan-progress-halo');
      const existingBeacon = domEl.querySelector('.wan-progress-beacon');
      if (isProgressActive && v) {
        if (!existingHalo) {
          const halo = document.createElementNS(svgNs, 'rect');
          halo.setAttribute('class', 'wan-progress-halo');
          halo.setAttribute('x', '-14');
          halo.setAttribute('y', '-10');
          halo.setAttribute('width', String(v.width + 28));
          halo.setAttribute('height', String(v.height + 20));
          halo.setAttribute('rx', '12');
          halo.setAttribute('pointer-events', 'none');
          domEl.insertBefore(halo, domEl.firstChild);
        }
        if (!existingBeacon) {
          const beacon = document.createElementNS(svgNs, 'circle');
          beacon.setAttribute('class', 'wan-progress-beacon');
          beacon.setAttribute('cx', '-6');
          beacon.setAttribute('cy', '-4');
          beacon.setAttribute('r', '11');
          beacon.setAttribute('pointer-events', 'none');
          domEl.appendChild(beacon);
        }
        // Đưa nút đang sáng lên lớp trên cùng trong viewport để không bị che khuất
        if (domEl.parentNode) {
          domEl.parentNode.appendChild(domEl);
        }
      } else {
        if (existingHalo) existingHalo.remove();
        if (existingBeacon) existingBeacon.remove();
      }

      domEl.classList.toggle('is-dimmed', isDimmed && !isSelected && !isProgressActive);
      domEl.classList.toggle('is-highlighted', isHighlighted);
    }

    this.updateMinimapProgressMarkers();
  }

  private selectElement(id: string | null): void {
    this.selectedId = id;
    this.applyVisualState();
    this.renderInspector();
    if (this.actualProgressMode) {
      this.container.querySelectorAll('.wan-progress-node-chip').forEach((chip) => {
        chip.classList.toggle('active', (chip as HTMLElement).dataset.nodeId === id);
      });
    }
    if (this.activeSidebarTab === 'stations') {
      this.renderSidebarContent();
    }
  }

  private showToast(message: string): void {
    const existing = document.querySelector('.wan-app-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'wan-app-toast';
    toast.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
      <span>${message}</span>
    `;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 250);
    }, 2800);
  }

  private renderInspector(): void {
    const inspector = this.container.querySelector('#wan-inspector') as HTMLElement;
    if (!inspector) return;

    if (!this.selectedId) {
      inspector.classList.add('hidden');
      return;
    }

    const v = this.vertexMap.get(this.selectedId);
    const e = this.edgeMap.get(this.selectedId);
    if (!v && !e) {
      inspector.classList.add('hidden');
      return;
    }

    inspector.classList.remove('hidden');

    if (v) {
      const isAuthed = AuthManager.canEdit();
      const isReadOnlyUser = AuthManager.isReadOnlyUnit();
      const loggedUnit = AuthManager.getLoggedInUnit();
      // Find nearby elements within 280px
      const cx = v.x + v.width / 2;
      const cy = v.y + v.height / 2;
      const nearby = this.vertices
        .filter(
          (other) =>
            other.id !== v.id &&
            other.plainText &&
            other.category !== 'legend' &&
            Math.hypot(other.x + other.width / 2 - cx, other.y + other.height / 2 - cy) < 280
        )
        .slice(0, 8);

      inspector.innerHTML = `
        <div class="wan-inspector-header">
          <div>
            <span class="wan-inspector-kicker">PHẦN TỬ NÚT / THIẾT BỊ #${v.id}</span>
            <h3>${v.plainText || CATEGORY_LABELS[v.category] || 'Khối hình học'}</h3>
          </div>
          <button id="btn-close-inspector" class="wan-icon-btn" title="Đóng (Esc)">&times;</button>
        </div>

        <div class="wan-inspector-body">
          <div class="wan-prop-group">
            ${!isAuthed
          ? `
              <div class="wan-prop-row">
                <span>Phân loại:</span>
                <strong>${CATEGORY_LABELS[v.category] || v.category}</strong>
              </div>
              ${v.parameter
            ? `
                <div class="wan-prop-row">
                  <span>Thông số KT:</span>
                  <strong style="color: #2563eb;">${v.parameter}</strong>
                </div>
              `
            : ''
          }
            `
          : ''
        }
            <div class="wan-prop-row">
              <span>Khu vực:</span>
              <strong>${REGION_LABELS[v.region]}</strong>
            </div>
            <div class="wan-prop-row">
              <span>Tọa độ (X, Y):</span>
              <strong>${v.x} , ${v.y} px</strong>
            </div>
            <div class="wan-prop-row">
              <span>Kích thước (W &times; H):</span>
              <strong>${v.width} &times; ${v.height} px</strong>
            </div>
            ${v.startDate || v.endDate
          ? `
              <div class="wan-prop-row">
                <span>Tiến độ (Start – End):</span>
                <strong style="color: ${this.isVertexInActualProgress(v, Date.now()) ? '#15803d' : '#475569'};">
                  ${escapeHtml(this.formatDateVn(v.startDate) || '—')} &rarr; ${escapeHtml(this.formatDateVn(v.endDate) || '—')}
                </strong>
              </div>
            `
          : ''
        }
          </div>

          <div class="wan-edit-section">
            ${isAuthed
          ? `
              <div class="wan-auth-badge-admin">👑 Quyền: Quản trị viên (Được phép sửa)</div>
              <label class="wan-field">
                <span>Nhãn hiển thị</span>
                <input id="edit-v-text" type="text" value="${v.plainText.replace(/"/g, '&quot;')}" />
              </label>
              <label class="wan-field">
                <span>Phân loại</span>
                <select id="edit-v-category" class="wan-select">
                  ${Object.entries(CATEGORY_LABELS)
            .filter(([cat]) => !cat.startsWith('cable-') && cat !== 'frame')
            .map(([cat, label]) => `<option value="${cat}" ${v.category === cat ? 'selected' : ''}>${label}</option>`)
            .join('')}
                </select>
              </label>
              <label class="wan-field">
                <span>Thông số kỹ thuật</span>
                <input id="edit-v-parameter" type="text" placeholder="Nhập thông số kỹ thuật (vd: STM-16, 10GE, IP/MPLS...)" value="${(v.parameter || '').replace(/"/g, '&quot;')}" />
              </label>
              <div class="wan-field-row">
                <label class="wan-field">
                  <span>Màu nền</span>
                  <input id="edit-v-fill" type="color" value="${v.fillColor.startsWith('#') && v.fillColor.length === 7 ? v.fillColor : '#ffffff'}" />
                </label>
                <label class="wan-field">
                  <span>Màu viền</span>
                  <input id="edit-v-stroke" type="color" value="${v.strokeColor.startsWith('#') && v.strokeColor.length === 7 ? v.strokeColor : '#000000'}" />
                </label>
              </div>
              <div class="wan-field-row">
                <label class="wan-field">
                  <span>Tọa độ X</span>
                  <input id="edit-v-x" type="number" value="${v.x}" />
                </label>
                <label class="wan-field">
                  <span>Tọa độ Y</span>
                  <input id="edit-v-y" type="number" value="${v.y}" />
                </label>
              </div>
              <div class="wan-inspector-actions">
                <button id="btn-focus-selected" class="wan-tool-btn wan-btn-primary">Phóng tới phần tử</button>
                <button id="btn-apply-edit" class="wan-tool-btn wan-btn-success">Cập nhật</button>
                <button id="btn-reset-edit" class="wan-tool-btn" title="Khôi phục thông tin gốc">Đặt lại</button>
              </div>
            `
          : `
              <div class="wan-auth-lock-card">
                <div class="wan-auth-lock-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  <span>Chế độ chỉ xem (Khóa chỉnh sửa)</span>
                </div>
                ${isReadOnlyUser
            ? `<p class="wan-auth-lock-desc">Tài khoản <strong>${escapeHtml(loggedUnit)}</strong> chỉ có quyền xem, không có quyền nhập hoặc chỉnh sửa dữ liệu.</p>`
            : `<p class="wan-auth-lock-desc">Đăng nhập với <strong>Quyền: Quản trị viên</strong> để chỉnh sửa tên, phân loại, thông số kỹ thuật và màu sắc của phần tử này.</p>
                <button id="btn-prompt-login" class="wan-tool-btn wan-btn-primary" style="width: 100%; margin-top: 8px;">Đăng nhập Quản trị viên</button>`}
              </div>
              <div class="wan-inspector-actions">
                <button id="btn-focus-selected" class="wan-tool-btn wan-btn-primary" style="width: 100%;">Phóng tới phần tử</button>
              </div>
            `
        }
          </div>

          ${nearby.length > 0
          ? `
            <div class="wan-nearby-section">
              <h4>Thiết bị / Trạm lân cận (${nearby.length})</h4>
              <div class="wan-nearby-list">
                ${nearby
            .map(
              (n) => `
                  <button class="wan-nearby-item" data-id="${n.id}">
                    <span>${n.plainText}</span>
                    <small>${CATEGORY_LABELS[n.category] || n.category}</small>
                  </button>
                `
            )
            .join('')}
              </div>
            </div>
          `
          : ''
        }
        </div>
      `;

      inspector.querySelector('#btn-close-inspector')?.addEventListener('click', () => {
        this.selectElement(null);
      });
      inspector.querySelector('#btn-focus-selected')?.addEventListener('click', () => {
        this.focusOnElement(v.id);
      });
      inspector.querySelector('#btn-prompt-login')?.addEventListener('click', () => {
        (this.container.querySelector('#wan-btn-auth-toggle') as HTMLElement | null)?.click();
      });
      inspector.querySelector('#btn-reset-edit')?.addEventListener('click', () => {
        this.resetCustomEdit(v.id);
        this.showToast(`Đã khôi phục thông tin gốc của phần tử #${v.id}!`);
      });
      inspector.querySelector('#btn-apply-edit')?.addEventListener('click', async () => {
        const newText = (inspector.querySelector('#edit-v-text') as HTMLInputElement).value.trim();
        const newCat = ((inspector.querySelector('#edit-v-category') as HTMLSelectElement)?.value as DeviceCategory) || v.category;
        const newParam = (inspector.querySelector('#edit-v-parameter') as HTMLInputElement)?.value.trim() || '';
        const newFill = (inspector.querySelector('#edit-v-fill') as HTMLInputElement).value;
        const newStroke = (inspector.querySelector('#edit-v-stroke') as HTMLInputElement).value;
        const newX = Number((inspector.querySelector('#edit-v-x') as HTMLInputElement).value);
        const newY = Number((inspector.querySelector('#edit-v-y') as HTMLInputElement).value);

        v.plainText = newText;
        v.category = newCat;
        v.parameter = newParam;
        if (v.lines.length > 0 && v.lines[0].runs.length > 0) {
          const baseRun = v.lines[0].runs[0];
          v.lines = [{ align: v.align, runs: [{ ...baseRun, text: newText }] }];
        } else if (newText) {
          v.lines = [
            {
              align: 'center',
              runs: [
                {
                  text: newText,
                  color: '#000000',
                  fontSize: 14,
                  fontFamily: 'Calibri',
                  bold: true,
                  underline: false,
                },
              ],
            },
          ];
        }
        if (v.fillColor !== 'none') v.fillColor = newFill;
        if (v.strokeColor !== 'none') v.strokeColor = newStroke;
        if (!isNaN(newX)) v.x = newX;
        if (!isNaN(newY)) v.y = newY;

        this.saveCustomEdit(v.id, {
          plainText: newText,
          category: newCat,
          parameter: newParam,
          fillColor: newFill,
          strokeColor: newStroke,
          x: v.x,
          y: v.y,
        });

        // Gửi cập nhật lên backend để ghi vào infor.json và đồng bộ infor.xlsx
        try {
          const token = AuthManager.getToken();
          const res = await fetch('/api/infor', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({
              id: v.id,
              parameter: newParam,
              categoryCode: newCat,
              categoryName: CATEGORY_LABELS[newCat] || newCat,
              title: newText,
              fillColor: newFill,
              strokeColor: newStroke,
              x1: v.x,
              y1: v.y,
            }),
          });
          if (res.ok) {
            this.showToast(`Đã lưu Phân loại & Thông số kỹ thuật của #${v.id} vào infor.xlsx!`);
          } else {
            this.showToast(`Đã lưu phần tử #${v.id} vào bộ nhớ cục bộ!`);
          }
        } catch {
          this.showToast(`Đã lưu phần tử #${v.id} vào bộ nhớ cục bộ!`);
        }

        this.initDiagramSvg();
        this.updateViewportTransform();
        this.renderInspector();
        this.renderSidebarContent();
      });

      inspector.querySelectorAll('.wan-nearby-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetId = (btn as HTMLElement).dataset.id || '';
          this.selectElement(targetId);
          this.focusOnElement(targetId);
        });
      });
    } else if (e) {
      const isAuthed = AuthManager.canEdit();
      const isReadOnlyUser = AuthManager.isReadOnlyUnit();
      const loggedUnit = AuthManager.getLoggedInUnit();
      const lengthPx = Math.round(Math.hypot(e.targetX - e.sourceX, e.targetY - e.sourceY));
      inspector.innerHTML = `
        <div class="wan-inspector-header">
          <div>
            <span class="wan-inspector-kicker">TUYẾN KẾT NỐI TRUYỀN DẪN #${e.id}</span>
            <h3>${e.labelPlainText || CATEGORY_LABELS[e.category]}</h3>
          </div>
          <button id="btn-close-inspector" class="wan-icon-btn" title="Đóng (Esc)">&times;</button>
        </div>

        <div class="wan-inspector-body">
          <div class="wan-prop-group">
            ${!isAuthed
          ? `
              <div class="wan-prop-row">
                <span>Đơn vị vận hành:</span>
                <strong>${CATEGORY_LABELS[e.category] || e.category}</strong>
              </div>
              ${e.parameter
            ? `
                <div class="wan-prop-row">
                  <span>Thông số KT:</span>
                  <strong style="color: #2563eb;">${e.parameter}</strong>
                </div>
              `
            : ''
          }
            `
          : ''
        }
            <div class="wan-prop-row">
              <span>Khu vực:</span>
              <strong>${REGION_LABELS[e.region]}</strong>
            </div>
            <div class="wan-prop-row">
              <span>Điểm đầu:</span>
              <strong>(${e.sourceX}, ${e.sourceY})</strong>
            </div>
            <div class="wan-prop-row">
              <span>Điểm cuối:</span>
              <strong>(${e.targetX}, ${e.targetY})</strong>
            </div>
            <div class="wan-prop-row">
              <span>Độ dài trên bản vẽ:</span>
              <strong>${lengthPx} px</strong>
            </div>
          </div>

          <div class="wan-edit-section">
            ${isAuthed
          ? `
              <div class="wan-auth-badge-admin">👑 Quyền: Quản trị viên (Được phép sửa)</div>
              <label class="wan-field">
                <span>Nhãn dung lượng / Tuyến cáp</span>
                <input id="edit-e-text" type="text" value="${e.labelPlainText.replace(/"/g, '&quot;')}" />
              </label>
              <label class="wan-field">
                <span>Phân loại</span>
                <select id="edit-e-category" class="wan-select">
                  ${Object.entries(CATEGORY_LABELS)
            .filter(([cat]) => cat.startsWith('cable-') || cat === 'other')
            .map(([cat, label]) => `<option value="${cat}" ${e.category === cat ? 'selected' : ''}>${label}</option>`)
            .join('')}
                </select>
              </label>
              <label class="wan-field">
                <span>Thông số kỹ thuật</span>
                <input id="edit-e-parameter" type="text" placeholder="Nhập thông số kỹ thuật (vd: 24 sợi G.652, 10Gbps...)" value="${(e.parameter || '').replace(/"/g, '&quot;')}" />
              </label>
              <div class="wan-field-row">
                <label class="wan-field">
                  <span>Màu tuyến cáp</span>
                  <input id="edit-e-color" type="color" value="${e.strokeColor.startsWith('#') && e.strokeColor.length === 7 ? e.strokeColor : '#0070c0'}" />
                </label>
                <label class="wan-field">
                  <span>Độ dày nét (px)</span>
                  <input id="edit-e-width" type="number" min="1" max="10" value="${e.strokeWidth}" />
                </label>
              </div>
              <div class="wan-inspector-actions">
                <button id="btn-focus-selected" class="wan-tool-btn wan-btn-primary">Phóng tới tuyến cáp</button>
                <button id="btn-apply-edge-edit" class="wan-tool-btn wan-btn-success">Cập nhật</button>
                <button id="btn-reset-edge-edit" class="wan-tool-btn" title="Khôi phục thông tin gốc">Đặt lại</button>
              </div>
            `
          : `
              <div class="wan-auth-lock-card">
                <div class="wan-auth-lock-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  <span>Chế độ chỉ xem (Khóa chỉnh sửa)</span>
                </div>
                ${isReadOnlyUser
            ? `<p class="wan-auth-lock-desc">Tài khoản <strong>${escapeHtml(loggedUnit)}</strong> chỉ có quyền xem, không có quyền nhập hoặc chỉnh sửa dữ liệu.</p>`
            : `<p class="wan-auth-lock-desc">Đăng nhập với <strong>Quyền: Quản trị viên</strong> để chỉnh sửa nhãn, loại cáp, thông số kỹ thuật và màu sắc tuyến kết nối.</p>
                <button id="btn-prompt-login" class="wan-tool-btn wan-btn-primary" style="width: 100%; margin-top: 8px;">Đăng nhập Quản trị viên</button>`}
              </div>
              <div class="wan-inspector-actions">
                <button id="btn-focus-selected" class="wan-tool-btn wan-btn-primary" style="width: 100%;">Phóng tới tuyến cáp</button>
              </div>
            `
        }
          </div>
        </div>
      `;

      inspector.querySelector('#btn-close-inspector')?.addEventListener('click', () => {
        this.selectElement(null);
      });
      inspector.querySelector('#btn-focus-selected')?.addEventListener('click', () => {
        this.focusOnElement(e.id);
      });
      inspector.querySelector('#btn-prompt-login')?.addEventListener('click', () => {
        (this.container.querySelector('#wan-btn-auth-toggle') as HTMLElement | null)?.click();
      });
      inspector.querySelector('#btn-reset-edge-edit')?.addEventListener('click', () => {
        this.resetCustomEdit(e.id);
        this.showToast(`Đã khôi phục thông tin gốc của tuyến cáp #${e.id}!`);
      });
      inspector.querySelector('#btn-apply-edge-edit')?.addEventListener('click', async () => {
        const newText = (inspector.querySelector('#edit-e-text') as HTMLInputElement).value.trim();
        const newCat = ((inspector.querySelector('#edit-e-category') as HTMLSelectElement)?.value as CableCategory) || e.category;
        const newParam = (inspector.querySelector('#edit-e-parameter') as HTMLInputElement)?.value.trim() || '';
        const newColor = (inspector.querySelector('#edit-e-color') as HTMLInputElement).value;
        const newW = Number((inspector.querySelector('#edit-e-width') as HTMLInputElement).value);

        e.labelPlainText = newText;
        e.category = newCat;
        e.parameter = newParam;
        e.strokeColor = newColor;
        if (!isNaN(newW) && newW > 0) e.strokeWidth = newW;
        if (e.labelLines.length > 0 && e.labelLines[0].runs.length > 0) {
          const baseRun = e.labelLines[0].runs[0];
          e.labelLines = [{ align: 'center', runs: [{ ...baseRun, text: newText }] }];
        } else if (newText) {
          e.labelLines = [
            {
              align: 'center',
              runs: [
                {
                  text: newText,
                  color: newColor,
                  fontSize: 14.11,
                  fontFamily: 'Calibri',
                  bold: true,
                  underline: false,
                },
              ],
            },
          ];
        }

        this.saveCustomEdit(e.id, {
          plainText: newText,
          category: newCat,
          parameter: newParam,
          strokeColor: newColor,
          strokeWidth: e.strokeWidth,
        });

        // Gửi cập nhật lên backend để ghi vào infor.json và đồng bộ infor.xlsx
        try {
          const token = AuthManager.getToken();
          const res = await fetch('/api/infor', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({
              id: e.id,
              parameter: newParam,
              categoryCode: newCat,
              categoryName: CATEGORY_LABELS[newCat] || newCat,
              title: newText,
              strokeColor: newColor,
              strokeWidth: e.strokeWidth,
            }),
          });
          if (res.ok) {
            this.showToast(`Đã lưu Phân loại & Thông số kỹ thuật của tuyến #${e.id} vào infor.xlsx!`);
          } else {
            this.showToast(`Đã lưu tuyến #${e.id} vào bộ nhớ cục bộ!`);
          }
        } catch {
          this.showToast(`Đã lưu tuyến #${e.id} vào bộ nhớ cục bộ!`);
        }

        this.initDiagramSvg();
        this.updateViewportTransform();
        this.renderInspector();
        this.renderSidebarContent();
      });
    }
  }

  private showTooltip(id: string, clientX: number, clientY: number): void {
    const v = this.vertexMap.get(id);
    const e = this.edgeMap.get(id);
    if (!v && !e) {
      this.tooltipEl.classList.add('hidden');
      return;
    }

    if (v && (v.category === 'frame' || (!v.plainText && v.category === 'boundary'))) {
      this.tooltipEl.classList.add('hidden');
      return;
    }

    const title = v
      ? v.plainText || CATEGORY_LABELS[v.category]
      : e?.labelPlainText || CATEGORY_LABELS[e?.category || ''];
    const subtitle = v
      ? `${CATEGORY_LABELS[v.category]} • ${REGION_LABELS[v.region]}`
      : `${CATEGORY_LABELS[e?.category || '']} • ${REGION_LABELS[e?.region || 'all']}`;

    const param = v ? v.parameter : e?.parameter;
    const isAuthed = AuthManager.canEdit();

    this.tooltipEl.innerHTML = `
      <div class="wan-tooltip-title">
        <span>${title}</span>
        ${isAuthed ? '<span class="wan-tooltip-admin-tag" title="Nhấn chuột để chỉnh sửa thông tin">✏️ Quản trị</span>' : ''}
      </div>
      <div class="wan-tooltip-sub">${subtitle}</div>
      ${param ? `<div class="wan-tooltip-param"><span class="wan-tooltip-param-label">Thông số KT:</span>${param}</div>` : ''}
    `;
    this.tooltipEl.classList.remove('hidden');

    const wrapRect = this.canvasWrapper.getBoundingClientRect();
    const left = Math.min(wrapRect.width - 260, clientX - wrapRect.left + 14);
    const top = Math.max(12, clientY - wrapRect.top - 48);
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private focusOnElement(id: string): void {
    const v = this.vertexMap.get(id);
    const e = this.edgeMap.get(id);
    if (v) {
      const pad = v.category === 'station' ? 420 : 280;
      this.zoomToBounds(
        {
          x: v.x - pad,
          y: v.y - pad,
          w: v.width + pad * 2,
          h: v.height + pad * 2,
        },
        true
      );
    } else if (e) {
      const minX = Math.min(e.sourceX, e.targetX);
      const minY = Math.min(e.sourceY, e.targetY);
      const w = Math.max(200, Math.abs(e.targetX - e.sourceX));
      const h = Math.max(200, Math.abs(e.targetY - e.sourceY));
      this.zoomToBounds(
        {
          x: minX - 220,
          y: minY - 220,
          w: w + 440,
          h: h + 440,
        },
        true
      );
    }
  }

  private zoomByFactor(factor: number): void {
    const rect = this.canvasWrapper.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const newScale = Math.min(3.5, Math.max(0.08, this.viewport.scale * factor));
    const diagX = (cx - this.viewport.x) / this.viewport.scale;
    const diagY = (cy - this.viewport.y) / this.viewport.scale;

    this.animateViewport({
      scale: newScale,
      x: cx - diagX * newScale,
      y: cy - diagY * newScale,
    });
  }

  public selectRegion(regId: RegionId, animate: boolean = true): void {
    this.activeRegion = regId;
    const regionBtns = this.container.querySelectorAll('.wan-region-pill');
    regionBtns.forEach((b) => {
      const match = (b as HTMLElement).dataset.region === regId;
      b.classList.toggle('active', match);
    });
    const preset = REGION_PRESETS.find((r) => r.id === regId);
    if (preset) {
      this.zoomToBounds(preset.bounds, animate);
    }
    if (this.activeSidebarTab === 'stations') {
      this.renderSidebarContent();
    }
  }

  private zoomToBounds(
    bounds: { x: number; y: number; w: number; h: number },
    animate: boolean
  ): void {
    const rect = this.canvasWrapper.getBoundingClientRect();
    const availW = Math.max(300, rect.width - 48);
    const availH = Math.max(240, rect.height - 48);

    const scaleX = availW / bounds.w;
    const scaleY = availH / bounds.h;
    const targetScale = Math.min(1.6, Math.max(0.09, Math.min(scaleX, scaleY)));

    const centerX = bounds.x + bounds.w / 2;
    const centerY = bounds.y + bounds.h / 2;
    const targetX = rect.width / 2 - centerX * targetScale;
    const targetY = rect.height / 2 - centerY * targetScale;

    if (animate) {
      this.animateViewport({ x: targetX, y: targetY, scale: targetScale });
    } else {
      this.viewport = { x: targetX, y: targetY, scale: targetScale };
      this.updateViewportTransform();
    }
  }

  private animateViewport(target: ViewportState): void {
    const start = { ...this.viewport };
    const duration = 280;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.viewport.x = start.x + (target.x - start.x) * ease;
      this.viewport.y = start.y + (target.y - start.y) * ease;
      this.viewport.scale = start.scale + (target.scale - start.scale) * ease;
      this.updateViewportTransform();
      if (t < 1) {
        requestAnimationFrame(step);
      }
    };

    requestAnimationFrame(step);
  }

  private updateViewportTransform(): void {
    if (!this.viewportGroup) return;
    const { x, y, scale } = this.viewport;
    this.viewportGroup.setAttribute(
      'transform',
      `translate(${x.toFixed(2)}, ${y.toFixed(2)}) scale(${scale.toFixed(4)})`
    );

    const zoomReadout = this.container.querySelector('#wan-zoom-label');
    if (zoomReadout) {
      zoomReadout.textContent = `${Math.round(scale * 100)}%`;
    }

    // Update minimap indicator rectangle
    if (this.minimapRect && this.canvasWrapper) {
      const wrapRect = this.canvasWrapper.getBoundingClientRect();
      const viewX = -x / scale;
      const viewY = -y / scale;
      const viewW = wrapRect.width / scale;
      const viewH = wrapRect.height / scale;

      this.minimapRect.setAttribute('x', viewX.toFixed(0));
      this.minimapRect.setAttribute('y', viewY.toFixed(0));
      this.minimapRect.setAttribute('width', Math.max(120, viewW).toFixed(0));
      this.minimapRect.setAttribute('height', Math.max(90, viewH).toFixed(0));
    }
  }

  private exportSvg(): void {
    const cloneSvg = this.svgElement.cloneNode(true) as SVGSVGElement;
    cloneSvg.setAttribute('viewBox', '60 60 6110 4120');
    cloneSvg.setAttribute('width', '6110');
    cloneSvg.setAttribute('height', '4120');
    const vp = cloneSvg.querySelector('#wan-viewport');
    vp?.removeAttribute('transform');

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(cloneSvg);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'so-do-wan-genco2-evnict.svg';
    a.click();
    URL.revokeObjectURL(url);
  }

  private exportPng(): void {
    const cloneSvg = this.svgElement.cloneNode(true) as SVGSVGElement;
    cloneSvg.setAttribute('viewBox', '60 60 6110 4120');
    cloneSvg.setAttribute('width', '3055');
    cloneSvg.setAttribute('height', '2060');
    const vp = cloneSvg.querySelector('#wan-viewport');
    vp?.removeAttribute('transform');

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(cloneSvg);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 3055;
      canvas.height = 2060;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) return;
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = 'so-do-wan-genco2-evnict.png';
          a.click();
          URL.revokeObjectURL(pngUrl);
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }
}

