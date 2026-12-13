{{- define "kiln.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 40 | trimSuffix "-" -}}
{{- end -}}

{{- define "kiln.environment" -}}
{{- $env := dict "PORT" "3000" "HOST" "0.0.0.0" -}}
{{- $root := .root -}}
{{- if eq .component "server" -}}
{{- $_ := set $env "KILN_ALLOWED_ORIGINS" "kiln://app" -}}
{{- end -}}
{{- if and (eq .component "server") $root.Values.postgresql.enabled -}}
{{- $_ := set $env "KILN_DATABASE_TLS" "off" -}}
{{- end -}}
{{- if and $root.Values.publicURL (ne .component "frontend") -}}
{{- if eq .component "server" -}}
{{- $_ := set $env "KILN_PUBLIC_URL" $root.Values.publicURL -}}
{{- end -}}
{{- $_ := set $env "KILN_ALLOWED_ORIGINS" (ternary (printf "%s,kiln://app" $root.Values.publicURL) $root.Values.publicURL (eq .component "server")) -}}
{{- end -}}
{{- if eq .component "frontend" -}}
{{- $_ := set $env "KILN_API_UPSTREAM" (default (printf "http://%s-server:%v" (include "kiln.fullname" $root) $root.Values.server.service.port) .config.apiUpstream) -}}
{{- $auth := .config.authUpstream -}}
{{- if and (not $auth) $root.Values.worker.enabled -}}
{{- $auth = printf "http://%s-worker:%v" (include "kiln.fullname" $root) $root.Values.worker.service.port -}}
{{- end -}}
{{- $_ := set $env "KILN_AUTH_UPSTREAM" (required "frontend.authUpstream is required when worker.enabled=false" $auth) -}}
{{- end -}}
{{- $env = mergeOverwrite $env .config.env -}}
{{- range $key, $value := $env }}
- name: {{ $key }}
  value: {{ $value | toString | quote }}
{{- end -}}
{{- end -}}

{{- define "kiln.fullname" -}}
{{- default (printf "%s-%s" .Release.Name (include "kiln.name" .)) .Values.fullnameOverride | trunc 50 | trimSuffix "-" -}}
{{- end -}}

{{- define "kiln.selector" -}}
app.kubernetes.io/name: {{ include "kiln.name" .root }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .component }}
{{- end -}}

{{- define "kiln.labels" -}}
{{ include "kiln.selector" . }}
app.kubernetes.io/version: {{ .root.Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .root.Chart.Name .root.Chart.Version | replace "+" "_" | quote }}
{{- end -}}

{{- define "kiln.image" -}}
{{- if .image.digest -}}
{{- printf "%s@%s" .image.repository .image.digest -}}
{{- else -}}
{{- printf "%s:%s" .image.repository (default .root.Chart.AppVersion .image.tag) -}}
{{- end -}}
{{- end -}}
