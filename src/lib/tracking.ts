export const facebookPixel = import.meta.env.PROD
	? `
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '1075861671324242');
fbq('track', 'PageView');
`
	: "";

export const gtmTag = import.meta.env.PROD
	? {
			async: true,
			src: "https://www.googletagmanager.com/gtag/js?id=AW-1044703253",
		}
	: {};

export const googleTag = import.meta.env.PROD
	? `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'AW-1044703253');
`
	: "";
