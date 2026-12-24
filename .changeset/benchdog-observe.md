---
'kiln': minor
'@kiln/desktop': minor
---

Benchdog Observe: kiln-server and kiln-auth send their traces, logs and errors to the OTel
Collector when `KILN_OTLP_ENDPOINT` is set. The Observe pages of the Benchdog dashboard read
ClickHouse when `KILN_OBSERVE_CLICKHOUSE_URL` is set. The PWA sends page views, web vitals and
errors with no ID and no cookie when its build sets a Collector.
