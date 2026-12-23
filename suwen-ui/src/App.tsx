import { createRouter, defineRoute, intentPreload } from '@solidjs/router';
import { lazy, Loading } from 'solid-js';
import { ErrorPage } from './components/Common';
import Layout from './components/Layout';
import {
	archives,
	article,
	articles,
	gallerySorts,
	short,
	shorts,
	sortFrom,
	thumbnails
} from './lib/data';
import { Home, Tag } from './pages/Articles';
import './icons.css';
import './app.css';

const Router = createRouter({
	preloadLinks: intentPreload({ delay: 60 }),
	routes: [
		{
			path: '/',
			component: Home,
			preload: ({ location }) =>
				Promise.all([thumbnails(), articles(sortFrom(location.search), undefined)])
		},
		defineRoute({
			path: '/articles/:slug',
			component: lazy(() => import('./pages/Article')),
			preload: ({ params }) => article(params.slug)
		}),
		{
			path: '/shorts',
			component: lazy(() => import('./pages/Shorts')),
			preload: ({ location }) => shorts(sortFrom(location.search, gallerySorts))
		},
		defineRoute({
			path: '/shorts/:slug',
			component: lazy(() => import('./pages/Short')),
			preload: ({ params }) => short(params.slug)
		}),
		{
			path: '/archives',
			component: lazy(() => import('./pages/Archives')),
			preload: () => archives()
		},
		defineRoute({
			path: '/tags/:tag',
			component: Tag,
			preload: ({ params, location }) => articles(sortFrom(location.search), params.tag)
		}),
		{ path: '*404', component: () => <ErrorPage status={404} /> }
	]
});

export default function App() {
	return (
		<Loading fallback={<div class="progress" role="progressbar" aria-label="加载中" />}>
			<Router>{(props) => <Layout>{props.children}</Layout>}</Router>
		</Loading>
	);
}
