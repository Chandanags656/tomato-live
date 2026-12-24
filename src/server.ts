await fastify.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
      filter: true,
      displayRequestDuration: true,
    },
    theme: {
      title: 'Tomato Live API Docs',
      css: [
        {
          filename: 'tomato-theme.css',
          content: `
            body {
              background: #f8f9fb !important;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
            }
            .swagger-ui .topbar {
              background: linear-gradient(135deg, #e23744 0%, #b91c1c 100%) !important;
              padding: 12px 0 !important;
              box-shadow: 0 4px 12px rgba(226, 55, 68, 0.25) !important;
            }
            .swagger-ui .topbar .download-url-wrapper .select-label select {
              border: 2px solid #ffffff !important;
            }
            .swagger-ui .info .title {
              color: #e23744 !important;
              font-weight: 800 !important;
            }
            .swagger-ui .opblock {
              border-radius: 10px !important;
              box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05) !important;
              border: none !important;
              margin-bottom: 12px !important;
            }
            .swagger-ui .opblock .opblock-summary {
              border-radius: 10px !important;
              padding: 8px 14px !important;
            }
            .swagger-ui .btn.execute {
              background-color: #e23744 !important;
              border-color: #e23744 !important;
              border-radius: 6px !important;
            }
          `,
        },
      ],
    },
  });
