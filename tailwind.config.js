/** @type {import('tailwindcss').Config} */
const hslToken = (token) => `hsl(var(--${token}) / <alpha-value>)`;

module.exports = {
  darkMode: ["class"],
  content: [
    "./components/**/*.{js,jsx,ts,tsx}",
    "./pages/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./core/**/*.{ts,tsx}",
    "./platform/**/*.{ts,tsx}",
    "./domains/**/*.{ts,tsx}",
    "./shared/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				border: hslToken("border"),
				input: hslToken("input"),
				ring: hslToken("ring"),
				background: hslToken("background"),
				foreground: hslToken("foreground"),
				scrim: hslToken("scrim"),
				surface: {
					DEFAULT: hslToken("surface"),
					foreground: hslToken("surface-foreground")
				},
				primary: {
					DEFAULT: hslToken("primary"),
					foreground: hslToken("primary-foreground")
				},
				'primary-hover': hslToken("primary-hover"),
				brand: {
					DEFAULT: hslToken("brand"),
					foreground: hslToken("brand-foreground")
				},
				action: {
					DEFAULT: hslToken("action"),
					foreground: hslToken("action-foreground")
				},
				'action-hover': hslToken("action-hover"),
				secondary: {
					DEFAULT: hslToken("secondary"),
					foreground: hslToken("secondary-foreground")
				},
				destructive: {
					DEFAULT: hslToken("destructive"),
					foreground: hslToken("destructive-foreground")
				},
				'destructive-soft': { DEFAULT: hslToken("destructive-soft"), foreground: hslToken("destructive-soft-foreground") },
				success: { DEFAULT: hslToken("success"), foreground: hslToken("success-foreground") },
				'success-soft': { DEFAULT: hslToken("success-soft"), foreground: hslToken("success-soft-foreground") },
				warning: { DEFAULT: hslToken("warning"), foreground: hslToken("warning-foreground") },
				'warning-soft': { DEFAULT: hslToken("warning-soft"), foreground: hslToken("warning-soft-foreground") },
				info: { DEFAULT: hslToken("info"), foreground: hslToken("info-foreground") },
				'info-soft': { DEFAULT: hslToken("info-soft"), foreground: hslToken("info-soft-foreground") },
				muted: {
					DEFAULT: hslToken("muted"),
					foreground: hslToken("muted-foreground")
				},
				accent: {
					DEFAULT: hslToken("accent"),
					foreground: hslToken("accent-foreground")
				},
				popover: {
					DEFAULT: hslToken("popover"),
					foreground: hslToken("popover-foreground")
				},
				card: {
					DEFAULT: hslToken("card"),
					foreground: hslToken("card-foreground")
				},
				elevation: {
					sunken: { bg: hslToken("elevation-sunken"), border: hslToken("elevation-sunken-border") },
					default: { bg: hslToken("elevation-default"), border: hslToken("elevation-default-border") },
					raised: { bg: hslToken("elevation-raised"), border: hslToken("elevation-raised-border") },
					overlay: { bg: hslToken("elevation-overlay"), border: hslToken("elevation-overlay-border") },
					prominent: { bg: hslToken("elevation-prominent"), border: hslToken("elevation-prominent-border") }
				},
				sidebar: {
					DEFAULT: hslToken("sidebar-background"),
					foreground: hslToken("sidebar-foreground"),
					'muted-foreground': hslToken("sidebar-muted-foreground"),
					submenu: hslToken("sidebar-submenu"),
					primary: hslToken("sidebar-primary"),
					'primary-foreground': hslToken("sidebar-primary-foreground"),
					accent: hslToken("sidebar-accent"),
					'accent-foreground': hslToken("sidebar-accent-foreground"),
					border: hslToken("sidebar-border"),
					ring: hslToken("sidebar-ring")
				}
			},
			fontSize: {
				"gerit-grid-control": "0.65rem",
				"gerit-dashboard-timeline-label": "0.72rem",
				"gerit-sidebar-label": "0.74rem",
				"gerit-dashboard-summary": "0.92rem",
				"gerit-profile-menu-item": "1.08rem",
				"gerit-profile-name": "1.65rem",
				"gerit-profile-avatar": "1.9rem",
				"gerit-auth-title": "2rem",
			},
			letterSpacing: {
				"gerit-page-title": "0.03em",
				"gerit-control-label": "0.06em",
				"gerit-grid-label": "0.08em",
				"gerit-sidebar-label": "0.12em",
				"gerit-grid-control": "0.14em",
				"gerit-insight-heading": "0.28em",
				"gerit-form-section": "0.2em",
				"gerit-overline": "0.3em",
				"gerit-brand": "0.42em",
				"gerit-auth-title": "-0.04em",
			},
			opacity: {
			14: "0.14",
			18: "0.18",
			55: "0.55",
			72: "0.72",
			88: "0.88",
		},
		borderRadius: {
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			},
  			'slide-in-left': {
  				from: {
  					transform: 'translateX(-100%)'
  				},
  				to: {
  					transform: 'translateX(0)'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out',
  			'slide-in-left': 'slide-in-left 0.3s ease-out'
  		}
  	}
  },
  plugins: [require("tailwindcss-animate")],
};
