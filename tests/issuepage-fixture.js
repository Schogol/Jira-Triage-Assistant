// issuepage-fixture.js - two made-up issue pages for layout-check.js: NEW, the page as Jira draws it since December 2026
// (its "work item" layout), and OLD, the page as it was. Each has the elements JiTA looks for, nested as on the real
// page (written down from saved pages), with Jira's own class names left out and every text made up. The style block gives
// the boxes a layout near the real one: two columns, and the new page's header a column of boxes in which the title and
// its icon buttons share one line (.head-col stacks what it holds, .head-row sets it side by side).
'use strict';

const CSS = '<style>' +
    '[data-testid="work-item-layout.columns"], .old-columns { display: flex; align-items: flex-start; width: 1300px; }' +
    '[data-testid="work-item-layout.content-section"], .old-main { flex: 1 1 auto; min-width: 0; padding: 0 24px; }' +
    '[data-testid="work-item-layout.sidebar-section"], .old-side { flex: 0 0 420px; padding: 0 16px; }' +
    '.head-col { display: flex; flex-direction: column; } .head-row { display: flex; flex-direction: row; flex: 1 1 auto; min-width: 0; }' +
    '.title-line { align-items: flex-start; gap: 8px; } .title-line > :last-child { flex: none; }' +
    '[data-testid="work-item-layout.layout-header.summary-field-wrapper"] { flex: 1 1 auto; min-width: 0; } h1 { margin: 0; font-size: 24px; line-height: 28px; }' +
    '.icon-row, .old-toolbar { display: flex; align-items: center; gap: 4px; }' +
    '.icon-row button[data-testid], .old-toolbar button { height: 32px; min-width: 32px; }' +   // Jira's own buttons, not the ones JiTA adds to the new row
    '[data-testid="work-item-layout.layout-sidebar.sticky-status-container"] { position: sticky; top: 0; padding: 8px 0; }' +
    '#jira-issue-header-actions { position: sticky; top: 0; height: 56px; display: flex; justify-content: flex-end; align-items: center; }' +
    'label { display: block; font-size: 12px; } section { display: block; }' +
    '</style>';

// Jira's own dates stand at the foot of the right column, in both makes: Created and Updated, and on an issue that has
// been resolved a third row, Resolved (its name read in Jira's own script; drawn only while the issue has that date).
const RESOLVED_ROW = '<div data-testid="resolved-date.ui.read.meta-date"><span>Resolved yesterday</span></div>';

// ---- the page as it is now ----
const crumb = (key) => '<a data-testid="issue.views.issue-base.foundation.breadcrumbs.current-issue.item" href="/browse/' + key + '"><span>' + key + '</span></a>';
// One field: an unnamed box, in it the field with its label, its value and (pinned by an admin) a handle to drag it by.
const field = (id, pin, label, value) => '<div><div data-testid="work-item-field.' + id + '.' + pin + '-field">' +
    '<label data-testid="work-item-field.' + id + '.label">' + label + '</label>' +
    '<div data-testid="work-item-field.' + id + '.value-container"><div data-testid="work-item-field.' + id + '.tag-group">' + value + '</div></div>' +
    '<div data-testid="work-item-field.' + id + '.trailing-actions"></div>' +
    (pin === 'admin-pinned' ? '<button type="button" aria-label="Reorder" data-testid="work-item-field.' + id + '.admin-pinned-field.pinned-reorder-drag-handle"></button>' : '') +
    '</div></div>';
const rich = (text) => '<div><div role="presentation"><div><div data-component-selector="jira-issue-view-rich-text-inline-edit-view-container">' +
    '<div role="presentation"><div class="ak-renderer-document"><p>' + text + '</p></div></div></div></div></div></div>';
const box = (fields) => '<div data-testid="work-item-dynamic-field-mapper.pinned-fields-section">' + fields.join('') + '</div>';
// A section of the right column that is no group: a heading with a toggle, and what it holds.
const heading = (testid, inner) => '<div role="heading" aria-level="2" data-context-panel-reorder-heading="true" data-testid="' + testid + '">' + inner + '</div>';
const section = (name, wrapper, inner) => '<div data-testid="work-item-layout.layout-sidebar.reorder-section.' + name + '"><div><div><div data-testid="' + wrapper + '">' + inner + '</div></div>' +
    '<div data-testid="work-item-layout.layout-sidebar.reorder-handle-wrap.' + name + '"><button type="button" aria-label="Reorder ' + name + '"></button></div></div></div>';
// A group: its header in a <section>, its body beside it (empty and inert while shut), the two in one unnamed box. The
// title sits as deep in the header as on the real page: Declutter climbs from it, and no further than twelve boxes.
const group = (id, title, sub, open, body) => '<div><section data-testid="issue-view-layout-group.common.ui.collapsible-group-factory.context-group-' + id + '" data-vc="context-group-' + id + '-header">' +
    '<div data-vc="context-group-' + id + '-header-content"><div><div role="button" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '"><div><div><div><div>' +
    '<h2 data-component-selector="jira-issue-view-layout-group-common-ui-title-styled" data-testid="issue-view-layout-group.common.ui.collapsible-group-factory.title">' +
    '<div data-testid="issue-view-layout-group.context-panel-app-title"><span>' + title + '</span></div></h2>' +
    (sub ? '<span data-component-selector="jira-issue-view-layout-group-common-ui-sub-title-styled" aria-hidden="true"><div><div>' + sub + '</div></div></span>' : '') +
    '</div></div></div></div><span data-vc="issue-view-group-chevron"></span></div></div></div></section>' +
    '<div data-testid="issue-view-layout-group.animated-body">' + (open ? body : '<div aria-hidden="true" inert=""></div>') + '</div></div>';

// The Activity section in a wide column: the name of the view shown beside the heading, the views as tabs, and at their
// end the Apps button, a dropdown of the views apps bring (Zendesk Support, the one with the composer). The button's
// label while no app's view is shown was not seen on a saved page; nothing reads it.
const tab = (name, label, on) => '<button type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" id="work-item-activity-feed-tabpanel-tab-' + name + '" aria-controls="work-item-activity-feed-tabpanel" ' +
    'data-testid="work-item-activity-feed.ui.buttons.' + name + '"><div>' + (name === 'All' ? '' : '<span aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"></svg></span>') + '<span>' + label + '</span></div></button>';
const ACTIVITY = '<div data-testid="activity-feed.activity-panel"><div data-testid="activity-feed.work-item-activity-feed-layout"><div><div>' +
    '<div data-testid="activity-feed.collapsible-section"><div>' +
        '<div><div tabindex="-1"><div><span role="heading" aria-level="2" data-testid="issue.views.common.collapsible-section.ACTIVITY.title">Activity</span>' +
            '<div><span data-testid="activity-feed.selected-tab-label">Comments</span></div></div></div>' +
            '<span><button aria-expanded="true" aria-label="Activity" type="button" data-testid="issue.views.common.collapsible-section.ACTIVITY.toggle"></button></span></div>' +
        '<div><div><div><div><div>' +
            '<div role="tablist" aria-label="Show">' + tab('All', 'All') + tab('Comments', 'Comments', true) + tab('History', 'History') + tab('Worklog', 'Work log') + '<div>' + tab('Approvals', 'Approvals') + '</div></div>' +
            '<button type="button" aria-label="Apps" aria-expanded="false" aria-haspopup="true" data-testid="work-item-activity-feed.ui.buttons.apps"><div><span aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"></svg></span><span>Apps</span></div></button>' +
        '</div></div>' +
        '<button aria-expanded="false" aria-haspopup="true" type="button" data-testid="activity-feed.overflow-menu-trigger"><span><span>More actions</span></span></button>' +
        '</div></div></div>' +
    '</div></div>' +
    // under the heading: the one box that holds the view shown
    '<div><div><div role="region" aria-label="Activity section"><div id="work-item-activity-feed-tabpanel" role="tabpanel" tabindex="0"><div><div><p>A comment.</p></div></div></div></div></div></div>' +
    '</div></div></div></div>';
// ...in a narrow column: the tabs and the Apps button give way to one dropdown, which reads the name of the view shown.
const ACTIVITY_NARROW = '<div><button aria-expanded="false" aria-haspopup="true" aria-live="polite" aria-label="Show" type="button" data-testid="work-item-activity-feed.ui.compact-activity-dropdown--trigger">' +
    '<span><div><span>Comments</span></div></span><span><span aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"></svg></span></span></button></div>';
// The Apps dropdown once opened, drawn right after its button: one item for each app's view. The narrow column's dropdown
// was not seen open; the checks give it a menu of the same make.
const APP_VIEW = 'work-item-activity-feed.tab.ari:cloud:ecosystem::extension/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/static/zendesk-support-issue-activity';
const APPS_MENU = '<div data-testid="work-item-activity-feed.ui.buttons.apps-dropdown--content--container"><div><div id="ds--dropdown--1" data-ds--level="1" data-placement="bottom-end" ' +
    'data-testid="work-item-activity-feed.ui.buttons.apps-dropdown--content" tabindex="0"><div aria-busy="false" data-testid="work-item-activity-feed.ui.buttons.apps-dropdown--menu-wrapper--menu-group" role="menu">' +
    '<div role="group" data-section="true"><button data-testid="' + APP_VIEW + '" role="menuitem" type="button"><span data-testid="' + APP_VIEW + '--primitive--container"><div>' +
    '<span data-item-title="true" data-testid="' + APP_VIEW + '--primitive--title"><span>Zendesk Support</span></span></div></span></button></div></div></div></div></div>';

const NEW = CSS + '<div id="jira-page-layout-main" data-testid="page-layout.main" role="main"><div><div data-testid="work-item-layout.columns">' +
    // The header: one column of the breadcrumbs and the title's block. That block is a column too, of one row, of one line;
    // in the line stand the title's box and, three boxes down, the row of icon buttons.
    '<div data-testid="work-item-layout.content-section"><div id="jira-issue-header"><div class="head-col">' +
        '<div class="head-row"><div data-component-selector="breadcrumbs-wrapper"><div role="list"><div role="listitem">' + crumb('EBR-1001') + '</div></div></div></div>' +
        '<div class="head-col title-block"><div class="head-row"><div class="head-row title-line">' +
            '<div data-testid="work-item-layout.layout-header.summary-field-wrapper"><div><h1 data-testid="work.item.summary.heading">A made-up report about a drone bay</h1></div></div>' +
            '<div><div class="head-row"><div class="head-row icon-row">' +
                '<div role="presentation"><button type="button" aria-label="View app actions" data-testid="work-item-layout.layout-header.content-panel-quick-action--trigger"><span></span></button></div>' +
                '<div class="head-row"><button type="button" aria-label="Add to work item" data-testid="work-item-quick-add.dropdown--trigger"><span></span></button></div>' +
                '<button type="button" aria-label="Agents" data-testid="work-item-agents-button.button"><span></span></button>' +
            '</div></div></div>' +
        '</div></div></div>' +
    '</div></div>' +
    '<div data-testid="work-item.description-field-section"><div>' +
        '<div data-testid="work-item-layout.description-field-section.section-heading-title"><span role="heading" aria-level="2" data-testid="issue.views.common.collapsible-section.DESCRIPTION.title">Key details</span></div>' +
        box([field('rich-text.description', 'unpinned', 'Description', rich('The drone bay shows no drones after a jump.')),
            field('rich-text.customfield_11007', 'unpinned', 'Reproduction Steps', rich('Undock, jump, open the drone bay.')),
            field('single-line-text.customfield_11662', 'unpinned', 'EVE Server', '<span>Tranquility</span>'),
            field('rich-text.customfield_11661', 'unpinned', 'Computer Info', '<span>None</span>')]) +
    '</div></div>' +
    ACTIVITY +
    '</div>' +
    '<div data-testid="flex-resizer.ui.handle.resizer"></div>' +
    '<div data-testid="work-item-layout.sidebar-section">' +
        '<div data-testid="work-item-layout.layout-sidebar.sticky-status-container"><div data-testid="status-category-actions-container.status-category-actions-container"><div><div>' +
            '<div data-work-item-actions-toolbar="status"><button type="button" aria-expanded="false" aria-haspopup="true" aria-label="Open - Change status" data-testid="issue.fields.status.common.ui.status-lozenge.2"><div>' +
                '<span data-testid="issue.fields.status.common.ui.status-lozenge.2--icon" aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"><path d="M0 0h1v1z"></path></svg></span>' +
                '<span data-testid="issue.fields.status.common.ui.status-lozenge.2--text">Open</span>' +
                '<span data-testid="issue.fields.status.common.ui.status-lozenge.2--chevron" aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"><path d="M0 0h1v1z"></path></svg></span>' +
            '</div></button></div><div data-work-item-actions-toolbar="resolution"></div></div>' +
            '<div><button type="button" aria-label="Watch options" data-testid="issue.watchers.action-button.root"><span>1</span></button>' +
            '<button type="button" aria-haspopup="true" data-testid="issue-meatball-menu.ui.dropdown-trigger.button"><span>More actions</span></button></div>' +
        '</div></div></div>' +
        '<div><div>' +
            section('details', 'work-item-layout.details-section-wrapper',
                heading('work-item-layout.details-section-collapsible-section', '<div><button type="button" aria-expanded="true" data-testid="issue.views.common.collapsible-section.WORK_ITEM_OVERVIEW_DETAILS.toggle">' +
                    '<div><span>Details</span><span><span aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"></svg></span></span></div></button></div>') +
                '<div>' + box([field('assignee', 'admin-pinned', 'Assignee', '<span>Unassigned</span>'), field('user.reporter', 'admin-pinned', 'Reporter', '<span>A Reporter</span>'),
                    field('labels.labels', 'admin-pinned', 'Labels', '<span>Russian</span>'), field('date.duedate', 'admin-pinned', 'Due date', '<span>None</span>')]) +
                box([field('priority.priority', 'unpinned', 'Priority', '<span>Medium</span>')]) + '</div>') +
            '<div data-testid="work-item-layout.layout-sidebar.reorder-section.dev"><div><div><div>' +
                '<div data-vc="issue-view-context-group-development-context-panel"><div data-vc="issue-view-context-group-development-context-panel-inner">' +
                group('development', 'Development', '', true, '<div data-vc="development-context-panel-body"><span>Create branch</span></div>').replace(/^<div>|<\/div>$/g, '') +
                '</div></div></div>' +
                '<div data-testid="work-item-layout.layout-sidebar.reorder-handle-wrap.dev"><button type="button" aria-label="Reorder dev"></button></div></div></div></div>' +
            section('automation', 'work-item-layout.automation-section-wrapper',
                heading('work-item-layout.automation-section-collapsible-section', '<div><button type="button" aria-label="Expand Automation" data-testid="issue.views.common.collapsible-section.WORK_ITEM_AUTOMATION.toggle">' +
                    '<div><span>Automation</span><span><span aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"></svg></span></span></div></button></div>') + '<div></div>') +
            section('apps', 'work-item-layout.layout-sidebar.ecosystem-apps-wrapper',
                heading('work-item-layout.layout-sidebar.ecosystem-apps-collapsible-section', '<div tabindex="-1"><div><span>Apps</span><span>' +
                    '<button type="button" aria-expanded="true" aria-label="Collapse Apps" data-testid="issue.views.common.collapsible-section.ECOSYSTEM_CONTEXT_PANELS.toggle">' +
                    '<span aria-hidden="true"><svg viewBox="0 0 16 16" role="presentation"></svg></span></button></span></div></div>') +
                '<div role="region" aria-label="Apps section"><div>' +
                    group('sentry', 'Sentry', 'Linked Issues', false, '') +
                    // open, as v3.67.2 left it for whoever clicked Assign to GM: no sub-title then, so the header reads "Zendesk Support"
                    // alone. It lists the linked tickets; the composer is in the Activity section.
                    group('zendesk-support-issue-context', 'Zendesk Support', '', true, '<div data-vc="context-group-zendesk-support-issue-context-body"><label for="ticket-list-subdomain">Select Zendesk subdomain</label></div>') +
                '</div></div>') +
        '</div>' +
        '<div><div data-testid="created-date.ui.read.meta-date"><span>Created 3 days ago</span></div><div data-testid="updated-date.ui.read.meta-date"><span>Updated yesterday</span></div>' + RESOLVED_ROW + '</div>' +
        '</div>' +
    '</div>' +
    '</div></div></div>';

// ---- the page as it was ----
const oldField = (key, label, value) => '<div><div data-testid="issue-field-heading-styled-field-heading.' + key + '"><h3 data-component-selector="jira-issue-field-heading-field-heading-title">' + label + '</h3></div>' +
    '<div data-testid="issue.views.field.' + key + '"><span>' + value + '</span></div></div>';
const oldGroup = (name, title, sub, body) => '<div data-vc="issue-view-context-group-' + name + '"><div data-vc="issue-view-context-group-' + name + '-inner"><section>' +
    '<div role="button" tabindex="0" aria-expanded="true"><h2 data-testid="issue-view-layout-group.common.ui.collapsible-group-factory.title">' + title +
    (sub ? '<span data-component-selector="jira-issue-view-layout-group-common-ui-sub-title-styled">' + sub + '</span>' : '') + '</h2><span data-vc="issue-view-group-chevron"></span></div>' +
    '<div data-vc="' + name + '-body">' + body + '</div></section></div></div>';

const OLD = CSS + '<div id="jira-page-layout-main" role="main"><div class="old-columns">' +
    '<div class="old-main"><div id="jira-issue-header"><div role="list"><div role="listitem">' + crumb('EBR-1001') + '</div></div></div>' +
        '<h1 data-testid="issue.views.issue-base.foundation.summary.heading">A made-up report about a drone bay</h1>' +
        '<div class="old-toolbar"><div><button type="button" class="css-trigger" data-testid="issue-view-foundation.quick-add.quick-add-items-compact.apps-button-dropdown--trigger"><span class="css-inner"></span></button></div></div>' +
        '<div data-component-selector="jira-issue-view-rich-text-inline-edit-view-container"><div><p>The drone bay shows no drones after a jump.</p></div><div><p>Undock, jump, open the drone bay.</p></div></div>' +
        '<div role="tablist"><button type="button" role="tab" aria-selected="true">Comments</button><button type="button" role="tab" aria-selected="false">Zendesk Support</button></div>' +
    '</div>' +
    '<div class="old-side"><div id="jira-issue-header-actions"><button type="button" aria-label="Watch options"><span>1</span></button></div>' +
        '<div data-testid="issue.views.issue-base.foundation.status.status-field-wrapper"><button type="button" aria-expanded="false"><span>Open</span></button></div>' +
        '<div data-vc="issue-view-context-items-details-panel-slot">' + oldGroup('details-group', 'Details', '',
            oldField('assignee', 'Assignee', 'Unassigned') + oldField('labels', 'Labels', 'Russian') + oldField('duedate', 'Due date', 'None')) + '</div>' +
        oldGroup('development-context-panel', 'Development', '', '<span>Create branch</span>') +
        oldGroup('more-fields', 'More fields', 'Environment, Original estimate', oldField('environment', 'Environment', 'None')) +
        '<div><div data-testid="created-date.ui.read.meta-date"><span>Created 3 days ago</span></div><div data-testid="updated-date.ui.read.meta-date"><span>Updated yesterday</span></div>' + RESOLVED_ROW + '</div>' +
    '</div>' +
    '</div></div>';

// What Jira draws into that box once Zendesk Support is the view: the panel with the composer. Its first row is three
// selects that do not shrink, 220 px each: Zendesk's two, and JiTA's canned responses, which the script puts beside them
// on the real page (here it stands in the fixture: the script waits for a real select before it adds its own).
const zdSelect = (id, label, more) => '<div ' + (more || '') + 'style="flex: 0 0 220px; ' + (more ? 'margin-left: 4px;' : '') + '"><label' + (id ? ' for="' + id + '"' : '') + '>' + label + '</label><div style="height: 32px;"></div></div>';
const ZENDESK_PANEL = '<div><div><span hidden id="forge-ui-renderer"></span><div id="forge-ui-height-observer-wrapper"><div><div>' +
    '<div style="display: flex; gap: 8px;">' + zdSelect('subdomain-select', 'Select Zendesk subdomain') + zdSelect('ticket-select', 'Select Zendesk Ticket') +
        zdSelect('', 'Insert default response', 'data-lc="responses" ') + '</div>' +
    '<div role="tablist"><button type="button" role="tab" aria-selected="true">Add internal note</button><button type="button" role="tab" aria-selected="false">Add public reply</button></div>' +
    '<div style="min-height: 320px"><p>What the player and the GMs wrote.</p></div><button type="button" data-testid="add-comment-button">Add</button>' +
    '</div></div></div></div></div>';
// A report's comments as Jira's REST API answers for them, the newest first and rendered. The second is as hostile as a
// comment can be: what runs, frames, sends or draws, handlers, a style, an id of JiTA's own, addresses that are no web
// addresses. The third came without a rendering, and without an author.
const COMMENTS = { startAt: 0, maxResults: 100, total: 3, comments: [
    { id: '9003', author: { displayName: 'ISD Newest' }, created: '2026-12-17T10:15:00.000+0000', updated: '2026-12-17T10:15:00.000+0000', body: 'Reproduced on the test server.',
        // long enough to need a box that scrolls: forty lines after its list
        renderedBody: '<p>Reproduced on the test server.</p>\n<ul><li>one</li><li>two</li></ul>\n' + Array.from({ length: 40 }, (x, i) => '<p>line ' + (i + 1) + '</p>').join('\n') },
    { id: '9002', author: { displayName: 'ISD Careless' }, created: '2026-12-16T09:00:00.000+0000', updated: '2026-12-16T12:30:00.000+0000', body: 'x',
        renderedBody: '<p onclick="window.__zdcHit = 1" style="position: fixed" id="jita-side-group">Styled text</p><script>window.__zdcHit = 2;</script><img src="x" onerror="window.__zdcHit = 3">' +
            '<a href="javascript:window.__zdcHit = 4">a bad link</a> <a href="/browse/EDR-1">EDR-1</a><iframe src="/x"></iframe><form action="/y"><input name="q"></form>' +
            '<svg onload="window.__zdcHit = 5"></svg><img src="/secure/attachment/1/shot.png" alt="shot">' },
    { id: '9001', author: null, created: '2026-12-15T08:00:00.000+0000', updated: '2026-12-15T08:00:00.000+0000', body: 'Only the plain text of this one came.', renderedBody: '' }
] };

// What Jira draws there for its own Comments view: the comments, each with its number and, among its actions, its Reply
// button; and under them the line that a click turns into the editor a comment is written in.
const COMMENTS_VIEW = '<div><span><div data-testid="issue.activity.comments-list"><div><ul>' +
    ['9001', '9002', '9003'].map((id) => '<li tabindex="-1" data-pagination-comment-id="' + id + '" data-scrubber-id="' + id + '"><span data-testid="comment-base-item-' + id + '" data-comment-id="' + id + '">' +
        '<div data-testid="issue-comment-base.ui.comment.ak-comment.' + id + '"><p>A comment.</p><div data-testid="issue-comment-base.ui.comment.ak-comment.' + id + '-footer">' +
        '<div data-testid="issue-comment-base.ui.comment.custom-comment.' + id + '.comment-actions"><div><div role="presentation">' +
        '<button type="button" data-testid="issue-comment-base.ui.comment.custom-comment.reply-tooltip"><span role="img" aria-label="Reply"></span></button></div></div></div></div></div></span></li>').join('') + '</ul></div></div><span><div data-testid="sticky-wrapper"><div data-testid="editor-wrapper">' +
    '<div data-testid="issue.activity.comment"><div><button type="button" data-testid="issue-view-activity-comment.comment-add-editor.textarea"><span>Add a comment or press <span aria-hidden="true">M</span></span></button></div></div>' +
    '</div></div></span></span></div>';

module.exports = { NEW: NEW, OLD: OLD, ACTIVITY_NARROW: ACTIVITY_NARROW, APPS_MENU: APPS_MENU, ZENDESK_PANEL: ZENDESK_PANEL, COMMENTS: COMMENTS, COMMENTS_VIEW: COMMENTS_VIEW };
