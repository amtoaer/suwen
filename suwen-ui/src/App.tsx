import { createRouter, defineRoute, intentPreload } from '@solidjs/router';
import { lazy, Loading } from 'solid-js';
import { ErrorPage } from './components/Common';
import Layout from './components/Layout';
import { archives, article, articles, short, shorts, sortFrom, thumbnails } from './lib/data';
import { Home, Tag } from './pages/Articles';
import './icons.css';
import './app.css';

const Router = createRouter({
	preloadLinks: intentPreload({ delay: 60 }),
	routes: [
		{
			path: '/',
			component: Home,
			preload: ({ location }) => {
				void thumbnails();
				void articles(sortFrom(location.search), undefined);
			}
		},
		defineRoute({
			path: '/articles/:slug',
			component: lazy(() => import('./pages/Article')),
			preload: ({ params }) => {
				void article(params.slug);
			}
		}),
		{
			path: '/shorts',
			component: lazy(() => import('./pages/Shorts')),
			preload: ({ location }) => {
				void shorts(sortFrom(location.search));
			}
		},
		defineRoute({
			path: '/shorts/:slug',
			component: lazy(() => import('./pages/Short')),
			preload: ({ params }) => {
				void short(params.slug);
			}
		}),
		{
			path: '/archives',
			component: lazy(() => import('./pages/Archives')),
			preload: () => {
				void archives();
			}
		},
		defineRoute({
			path: '/tags/:tag',
			component: Tag,
			preload: ({ params, location }) => {
				void articles(sortFrom(location.search), params.tag);
			}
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
