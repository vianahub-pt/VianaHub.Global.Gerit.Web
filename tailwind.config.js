/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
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
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			surface: {
  				DEFAULT: 'hsl(var(--surface))',
  				foreground: 'hsl(var(--surface-foreground))'
  			},
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
                          'primary-hover': 'hsl(var(--primary-hover))',
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
                          'destructive-soft': { DEFAULT: 'hsl(var(--destructive-soft))', foreground: 'hsl(var(--destructive-soft-foreground))' },
                          success: { DEFAULT: 'hsl(var(--success))', foreground: 'hsl(var(--success-foreground))' },
                          'success-soft': { DEFAULT: 'hsl(var(--success-soft))', foreground: 'hsl(var(--success-soft-foreground))' },
                          warning: { DEFAULT: 'hsl(var(--warning))', foreground: 'hsl(var(--warning-foreground))' },
                          'warning-soft': { DEFAULT: 'hsl(var(--warning-soft))', foreground: 'hsl(var(--warning-soft-foreground))' },
                          info: { DEFAULT: 'hsl(var(--info))', foreground: 'hsl(var(--info-foreground))' },
                          'info-soft': { DEFAULT: 'hsl(var(--info-soft))', foreground: 'hsl(var(--info-soft-foreground))' },
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			clockfy: {
  				blue: '#03A9F4',
  				'blue-2': '#2F80ED',
  				'blue-3': '#0288D1',
  				'blue-cta': '#027DB6',
                                  'blue-focus-light': '#003CE0',
                                  'blue-focus-dark': '#B3C2FF',
  				success: '#4CAF50',
  				warning: '#FF9800',
  				danger: '#BC3232',
  				info: '#00BCD4',
  				'gray-1': '#F2F6F8',
  				'gray-2': '#E4EAEE',
  				'gray-3': '#C6D2D9',
  				'gray-4': '#9BA8B0',
  				'gray-5': '#37474F',
  				'gray-6': '#607D8B',
  				'gray-7': '#546E7A',
  				'gray-8': '#455A64',
  				'gray-9': '#37474F',
  				'gray-10': '#263238',
  				'gray-11': '#1D272C',
  				'gray-12': '#12191D'
  			},
  			elevation: {
  				sunken: {
  					bg: 'hsl(var(--elevation-sunken))',
  					border: 'hsl(var(--elevation-sunken-border))'
  				},
  				default: {
  					bg: 'hsl(var(--elevation-default))',
  					border: 'hsl(var(--elevation-default-border))'
  				},
  				raised: {
  					bg: 'hsl(var(--elevation-raised))',
  					border: 'hsl(var(--elevation-raised-border))'
  				},
  				overlay: {
  					bg: 'hsl(var(--elevation-overlay))',
  					border: 'hsl(var(--elevation-overlay-border))'
  				},
  				prominent: {
  					bg: 'hsl(var(--elevation-prominent))',
  					border: 'hsl(var(--elevation-prominent-border))'
  				}
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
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
