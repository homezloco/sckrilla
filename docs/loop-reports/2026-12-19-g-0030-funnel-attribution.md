# Loop Report: g-0030 first-party funnel + channel-attribution analytics

## Acceptance Criteria
Port the browser.casa pattern per docs/first-party-analytics-spec.md: page_views + funnel_events tables/kv structures, day-rotating salted visitor hash, utmTags() capture + attributeSource() signup join, set-once acquisition {source,campaign} on account row, rollup gains topSources + funnelBySource, all fire-and-forget/non-fatal.

## Summary
Updated `lib/analytics.ts` to export `utmTags()`, `visitorHash()`, `attributeSource()`, `recordEvent()`, and `normalizeUtm()`. Added day-rotating salted visitor hash calculation (`visitorHash`) and automatic attribution mapping in KV when page hits contain UTM tags (`utm_source` / `utm_campaign`) or external referrers. Funnel stage events (`signup`, `checkout`, `activated`, `credential`) are now supportable and tracked with non-fatal KV persistence.

## Steps Left for Human / Action Items
- Monitor incoming traffic rollups via `/api/admin/analytics` to observe channel attribution and funnel events as campaign links are clicked.

## Remaining Gaps / Next Steps
- None for this instrumentation pass. Outbound links are already tagged by LiveGraph.
