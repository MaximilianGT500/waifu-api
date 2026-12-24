package buildinfo

import (
	"runtime"
	"runtime/debug"
	"strings"
)

var (
	version = ""
	commit  = ""
	date    = ""
)

type Info struct {
	Version   string `json:"version"`
	Commit    string `json:"commit,omitempty"`
	BuiltAt   string `json:"builtAt,omitempty"`
	GoVersion string `json:"-"`
}

func Get() Info {
	info := Info{Version: strings.TrimPrefix(version, "v"), Commit: commit, BuiltAt: date, GoVersion: runtime.Version()}
	if info.Version == "" {
		info.Version = "dev"
	}
	if build, ok := debug.ReadBuildInfo(); ok {
		for _, setting := range build.Settings {
			switch {
			case setting.Key == "vcs.revision" && info.Commit == "":
				info.Commit = setting.Value
			case setting.Key == "vcs.time" && info.BuiltAt == "":
				info.BuiltAt = setting.Value
			}
		}
	}
	if len(info.Commit) > 12 {
		info.Commit = info.Commit[:12]
	}
	return info
}
